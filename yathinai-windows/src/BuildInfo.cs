// The workflow (.github/workflows/yathinai-windows.yml) writes the real build number here before building.
namespace YathinAI
{
    static class BuildInfo
    {
        public const int Build = 1;
        public const string Feed = "https://github.com/yathinapps/yathin_apps/releases/download/yathinai-windows/";
    }
}
