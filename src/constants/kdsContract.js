// Label KDS, salinan dari monitoring-frontend/src/utils/kds-contract.js.
// Folder itu repo terpisah dan tidak ada saat build di GitHub Actions, jadi
// tidak boleh diimpor dari sini. kds.test.js menjaga keduanya tetap sama.
export const KDS_STATUS_LABEL = Object.freeze({
  new: "Baru",
  preparing: "Diproses",
  ready: "Siap",
  served: "Diantar",
  cancelled: "Batal",
});

export const KDS_KIND_LABEL = Object.freeze({
  order: "Pesanan Baru",
  addition: "Tambahan",
  cancel: "Batal",
});
