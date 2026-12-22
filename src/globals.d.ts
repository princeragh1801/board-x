/** The app's version (package.json), set at build time */
declare const __APP_VERSION__: string;

/** The brand this build is for (brands/<id>/brand.json, chosen with BRAND=<id>) */
declare const __BRAND__: {
  id: string;
  name: string;
  shortName: string;
  description: string;
  appId: string;
  colors: {
    primary: string;
    accent: string;
    accentSoft: string;
    onAccent: string;
    background: string;
  };
};
