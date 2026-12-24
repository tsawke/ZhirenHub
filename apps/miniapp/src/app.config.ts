export default defineAppConfig({
  __usePrivacyCheck__: true,
  pages: ["pages/login/index", "pages/home/index", "pages/matching/index", "pages/me/index"],
  subPackages: [
    { root: "subpackages/matching", pages: ["edit/index", "detail/index"] },
    {
      root: "subpackages/tools",
      pages: [
        "profile/index",
        "organizations/index",
        "work-records/index",
        "files/index",
        "notifications/index",
        "about/index",
        "privacy/index",
        "user-agreement/index"
      ]
    },
    {
      root: "subpackages/admin",
      pages: [
        "index/index",
        "analytics/index",
        "students/index",
        "verification-reviews/index",
        "freshman-codes/index",
        "configuration/index",
        "allocation/index",
        "access/index",
        "operations/index",
        "activate/index"
      ]
    }
  ],
  lazyCodeLoading: "requiredComponents",
  window: {
    backgroundTextStyle: "light",
    navigationBarBackgroundColor: "#1F6F5F",
    navigationBarTitleText: "致仁Hub",
    navigationBarTextStyle: "white",
    backgroundColor: "#F5F7F4"
  },
  tabBar: {
    color: "#65716C",
    selectedColor: "#1F6F5F",
    backgroundColor: "#FFFFFF",
    borderStyle: "white",
    list: [
      {
        pagePath: "pages/home/index",
        text: "首页",
        iconPath: "assets/tabbar/home.png",
        selectedIconPath: "assets/tabbar/home-active.png"
      },
      {
        pagePath: "pages/matching/index",
        text: "匹配",
        iconPath: "assets/tabbar/matching.png",
        selectedIconPath: "assets/tabbar/matching-active.png"
      },
      {
        pagePath: "pages/me/index",
        text: "我的",
        iconPath: "assets/tabbar/me.png",
        selectedIconPath: "assets/tabbar/me-active.png"
      }
    ]
  }
});
