/**
 * Flip Electron fuses pada binary hasil electron-builder (afterPack), lalu
 * baca ulang untuk memastikan nilainya benar-benar tersimpan.
 */
const path = require("path");

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== "win32") return;
  if (process.env.DENPOS_SKIP_FUSES === "1") {
    console.warn("[fuses] dilewati karena DENPOS_SKIP_FUSES=1");
    return;
  }
  const { flipFuses, getCurrentFuseWire, FuseVersion, FuseV1Options, FuseState } = await import("@electron/fuses");
  const exe = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.exe`);
  const options = {
    version: FuseVersion.V1,
    [FuseV1Options.RunAsNode]: false,
    [FuseV1Options.EnableNodeCliInspectArguments]: false,
    [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
    [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
    [FuseV1Options.OnlyLoadAppFromAsar]: true,
    [FuseV1Options.EnableCookieEncryption]: true,
  };
  await flipFuses(exe, options);

  const actual = await getCurrentFuseWire(exe);
  const wrong = Object.entries(options).filter(([key, value]) => {
    if (key === "version") return false;
    return actual[key] !== (value ? FuseState.ENABLE : FuseState.DISABLE);
  });
  if (wrong.length) throw new Error(`[fuses] tidak sesuai: ${wrong.map(([key]) => key).join(", ")}`);
  console.log(`[fuses] terverifikasi: ${exe}`);
};
