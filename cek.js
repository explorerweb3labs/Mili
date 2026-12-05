const { TonClient, JettonMaster } = require("@ton/ton");
const { Address } = require("@ton/core");
const { sha256_sync } = require("@ton/crypto");

async function main() {
  const client = new TonClient({
    endpoint: "https://toncenter.com/api/v2/jsonRPC",
  });
  const address = Address.parse(
    "0:db76e8bac3c16fb8cddff03e42b4d15ec564da10e7b324840ecb31b813546d13"
  );
  const data = await client.open(JettonMaster.create(address)).getJettonData();

  console.log("Admin:", data.adminAddress?.toString() ?? "KOSONG");
  console.log("Mintable:", data.mintable);
  console.log("Supply:", data.totalSupply.toString());

  const s = data.content.beginParse();
  const type = s.loadUint(8);
  if (type === 1) {
    console.log("Metadata URL:", s.loadStringTail());
  } else if (type === 0) {
    const { Dictionary } = require("@ton/core");
    const dict = s.loadDict(
      Dictionary.Keys.Buffer(32),
      Dictionary.Values.Cell()
    );
    for (const k of ["uri", "name", "symbol", "decimals", "image"]) {
      const cell = dict.get(sha256_sync(k));
      if (!cell) continue;
      const v = cell.beginParse();
      v.loadUint(8);
      console.log(k + ":", v.loadStringTail());
    }
  } else {
    console.log("Format lain:", data.content.toString());
  }
}

main().catch((e) => console.error("GAGAL:", e.message));