import React from "react";
import Taro from "@tarojs/taro";
import { Button, View } from "@tarojs/components";
import { APP_RELEASES, APP_VERSION, mergeAppReleases } from "@zhiren-hub/contracts/releases";
import type { AppRelease } from "@zhiren-hub/contracts/types";
import { brand } from "@zhiren-hub/design-tokens";
import { PageHeader, Section } from "../../../components/ui";
import { api } from "../../../services/api";

export default function AboutPage() {
  const [releases, setReleases] = React.useState<AppRelease[]>(APP_RELEASES);
  const [showAllReleases, setShowAllReleases] = React.useState(false);
  const activationTaps = React.useRef(0);

  React.useEffect(() => {
    api
      .releases()
      .then((items) => {
        if (Array.isArray(items)) setReleases(mergeAppReleases(items));
      })
      .catch(() => undefined);
  }, []);

  const current = releases.find((release) => release.version === APP_VERSION) ?? releases[0];
  const history = releases.filter((release) => release.version !== current?.version);
  const visibleHistory = showAllReleases ? history : history.slice(0, 5);

  function openAdminActivation() {
    activationTaps.current += 1;
    if (activationTaps.current < 5) return;
    activationTaps.current = 0;
    void Taro.navigateTo({ url: "/subpackages/admin/activate/index" });
  }

  return (
    <View className="page">
      <PageHeader title="关于" subtitle={`${brand.chineseName} v${APP_VERSION}`} />
      {current && (
        <Section title="当前版本">
          <View className="split-row">
            <View className="section-heading" onClick={openAdminActivation}>
              {current.title}
            </View>
            <View className="subtitle">{current.date}</View>
          </View>
          {current.changes.slice(0, 3).map((change) => (
            <View className="release-change" key={change}>
              {change}
            </View>
          ))}
        </Section>
      )}
      <Section title="版本记录">
        {visibleHistory.map((release) => (
          <View className="release-entry" key={release.version}>
            <View className="split-row">
              <View className="section-heading">v{release.version}</View>
              <View className="subtitle">{release.date}</View>
            </View>
            <View className="subtitle">{release.title}</View>
            {release.changes.slice(0, 3).map((change) => (
              <View className="release-change" key={change}>
                {change}
              </View>
            ))}
          </View>
        ))}
        {history.length > 5 && (
          <Button className="button secondary" onClick={() => setShowAllReleases((value) => !value)}>
            {showAllReleases ? "收起历史版本" : `查看全部 ${history.length} 个历史版本`}
          </Button>
        )}
      </Section>
      <Section title="项目说明">
        <View className="subtitle">{brand.unofficialNotice}</View>
      </Section>
    </View>
  );
}
