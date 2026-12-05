const fs = require("fs");
const path = require("path");
const T = require("@ton/ton");
const { sha256_sync } = require("@ton/crypto");
const { Address, toNano, beginCell, Dictionary, internal, SendMode } = require("@ton/core");
const { findWallet } = require("./wallet");

const sleep = () => new Promise((r) => setTimeout(r, 1500));

function readWords() {
  const env = fs.readFileSync(path.join(__dirname, ".env"), "utf8");
  const line = env.split(/\r?\n/).map((l) => l.trim())
    .find((l) => l.startsWith("MNEMONIC="));
  if (!line) throw new Error("Baris MNEMONIC= tidak ada di .env");
  return line.slice(9).replace(/["',]/g, " ")
    .trim().toLowerCase().split(/\s+/);
}

async function main() {
  const meta = JSON.parse(
    fs.readFileSync(path.join(__dirname, "metadata.json"), "utf8"));
  const words = readWords();
  console.log("Jumlah kata:", words.length);

  const client = new T.TonClient({
    endpoint: "https://toncenter.com/api/v2/jsonRPC",
  });
  const minter = Address.parse(meta.address);
  const data = await client.open(T.JettonMaster.create(minter)).getJettonData();
  if (!data.adminAddress) throw new Error("Admin sudah kosong");
  console.log("Admin:", data.adminAddress.toString({ bounceable: false }));

  const found = await findWallet(words, data.adminAddress);
  if (!found) throw new Error("Tidak ada wallet yang cocok dengan admin");

  // pertahankan data lama, timpa yang diubah
  const s = data.content.beginParse();
  if (s.loadUint(8) !== 0) throw new Error("Metadata bukan on-chain");
  const dict = s.loadDict(Dictionary.Keys.Buffer(32), Dictionary.Values.Cell());
  for (const k of ["name", "symbol", "decimals", "description", "image"]) {
    if (meta[k] === undefined) throw new Error("metadata.json tanpa " + k);
    const value = beginCell().storeUint(0, 8)
      .storeStringTail(String(meta[k])).endCell();
    dict.set(sha256_sync(k), value);
    console.log(k, "=", meta[k]);
  }
  const content = beginCell().storeUint(0, 8).storeDict(dict).endCell();

  if (!process.argv.includes("--kirim")) {
    console.log("Mode cek saja, belum ada transaksi.");
    return;
  }

  // op 4 = change_content (jetton standar lama)
  const body = beginCell().storeUint(4, 32).storeUint(0, 64)
    .storeRef(content).endCell();
  await sleep();
  const wallet = client.open(found.w);
  const seqno = await wallet.getSeqno();
  await sleep();
  await wallet.sendTransfer({
    seqno,
    secretKey: found.key.secretKey,
    sendMode: SendMode.PAY_GAS_SEPARATELY,
    messages: [internal({ to: minter, value: toNano("0.15"), bounce: true, body })],
  });
  console.log("Terkirim. Cek transaksi di Tonviewer.");
}

main().catch((e) => console.error("GAGAL:", e.message));
