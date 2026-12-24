import React from "react";
import { View } from "@tarojs/components";
import { initCloudBase, isCloudBaseWeapp } from "./services/cloudbase";
import { useAuthStore } from "./store/auth";
import "./app.scss";

function App(props: { children: React.ReactNode }) {
  const hydrate = useAuthStore((state) => state.hydrate);

  React.useEffect(() => {
    hydrate();
    if (isCloudBaseWeapp()) {
      try {
        initCloudBase();
      } catch {
        // CloudBase can be unavailable in H5 preview; page-level errors explain the current data source.
      }
    }
  }, [hydrate]);

  return <View className="app-shell">{props.children}</View>;
}

export default App;
