// The Yathin OS ISO this setup was built for. CI rewrites this file with the newest ISO on the release before
// building; at run time setup still asks the GitHub releases API for the newest ISO and its SHA-256, and only
// falls back to these values when that answer can't be had.
namespace YathinOS
{
    static class BuildInfo
    {
        public const string Repo = "yathinapps/yathin_apps";
        public const string Tag = "yathinos-v0.1";
        public const string IsoName = "yathinos-0.2.5-amd64.iso";
        public const string IsoUrl = "https://github.com/yathinapps/yathin_apps/releases/download/yathinos-v0.1/yathinos-0.2.5-amd64.iso";
        public const string IsoSha256 = "5923e9f997dadb53bd9091be4354de6fd0332ee361cdf1829b5782e5e3e03b85";
        public const long IsoSize = 1637744640;
    }
}
