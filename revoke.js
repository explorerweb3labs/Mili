const fs = require("fs");
const path = require("path");
const { TonClient, JettonMaster } = require("@ton/ton");
const { findWallet } = require("./wallet");
const { sha256_sync } = require("@ton/crypto");
const { Address, beginCell, Dictionary, toNano, internal, SendMode } = require("@ton/core");

const sleep = () => new Promise((r) => setTimeout(r, 1500));

async function main() {
  const meta = JSON.parse(
    fs.readFileSync(path.join(__dirname, "metadata.json"), "utf8"));
  const client = new TonClient({
    endpoint: "https://toncenter.com/api/v2/jsonRPC",
  });
  const minter = Address.parse(meta.address);
  const data = await client.open(JettonMaster.create(minter)).getJettonData();
  if (!data.adminAddress) return console.log("Admin sudah kosong.");

  const zero = Address.parse("0:" + "0".repeat(64));
  if (data.adminAddress.equals(zero))
    return console.log("Ownership sudah di zero address.");

  // pengaman: metadata on-chain harus sudah sama dengan metadata.json
  const s = data.content.beginParse();
  if (s.loadUint(8) !== 0) throw new Error("Metadata bukan on-chain");
  const dict = s.loadDict(Dictionary.Keys.Buffer(32), Dictionary.Values.Cell());
  const beda = [];
  for (const k of ["name", "symbol", "decimals", "description", "image"]) {
    let v = null;
    const cell = dict.get(sha256_sync(k));
    if (cell) {
      const c = cell.beginParse();
      c.loadUint(8);
      v = c.loadStringTail();
    }
    console.log(k + ": " + v);
    if (v !== String(meta[k])) beda.push(k);
  }
  console.log("Supply (satuan terkecil):", data.totalSupply.toString());
  if (beda.length)
    throw new Error("Belum boleh revoke, masih beda: " + beda.join(", "));

  if (!process.argv.includes("--setuju"))
    return console.log("\nPERMANEN: setelah revoke tidak bisa mint atau " +
      "ubah metadata.\nJika yakin: node revoke.js --setuju");

  const env = fs.readFileSync(path.join(__dirname, ".env"), "utf8");
  const line = env.split(/\r?\n/).map((l) => l.trim())
    .find((l) => l.startsWith("MNEMONIC="));
  if (!line) throw new Error("Baris MNEMONIC= tidak ada di .env");
  const words = line.slice(9).replace(/["',]/g, " ")
    .trim().toLowerCase().split(/\s+/);
  const found = await findWallet(words, data.adminAddress);
  if (!found) throw new Error("Seed bukan milik wallet admin");

  // op 3 = change_admin
  const body = beginCell().storeUint(3, 32).storeUint(0, 64)
    .storeAddress(zero).endCell();
  await sleep();
  const wallet = client.open(found.w);
  const seqno = await wallet.getSeqno();
  await sleep();
  await wallet.sendTransfer({
    seqno,
    secretKey: found.key.secretKey,
    sendMode: SendMode.PAY_GAS_SEPARATELY,
    messages: [internal({ to: minter, value: toNano("0.05"), bounce: true, body })],
  });
  console.log("Terkirim. Tunggu 1-2 menit, lalu jalankan: node revoke.js");
}

main().catch((e) => console.error("GAGAL:", e.message));
