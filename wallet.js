const T = require("@ton/ton");
const C = require("@ton/crypto");
const { pbkdf2Sync } = require("crypto");

async function findWallet(words, admin) {
  const keys = [["TON", await C.mnemonicToPrivateKey(words)]];
  const seed = pbkdf2Sync(words.join(" "), "mnemonic", 2048, 64, "sha512");
  for (let i = 0; i < 10; i++) {
    const d = await C.deriveEd25519Path(seed, [44, 607, i]);
    keys.push(["BIP39 akun " + i, C.keyPairFromSeed(d)]);
  }

  const versions = ["V5R1", "V5Beta", "V4", "V3R2", "V3R1",
    "V2R2", "V2R1", "V1R3", "V1R2", "V1R1"];
  let match = null;

  for (const [label, key] of keys) {
    for (const v of versions) {
      const W = T["WalletContract" + v];
      if (!W) continue;
      const w = W.create({ publicKey: key.publicKey, workchain: 0 });
      const ok = w.address.equals(admin);
      if (label === "TON" || ok) {
        console.log(label, v, w.address.toString({ bounceable: false }),
          ok ? "<== COCOK" : "");
      }
      if (ok && !match) match = { w, key };
    }
  }
  return match;
}

module.exports = { findWallet };
