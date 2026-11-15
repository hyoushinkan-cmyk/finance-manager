"use client";

import { useEffect } from "react";
import { refreshJpyPerCnyFromMarket } from "@/lib/fx";

const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

export function FxRateUpdater() {
  useEffect(() => {
    const update = () => {
      void refreshJpyPerCnyFromMarket().catch((error) => {
        // Keep using the last successful rate when the network or provider is unavailable.
        console.warn("[fx] 获取最新汇率失败，继续使用已缓存汇率:", error);
      });
    };

    update();
    const timer = window.setInterval(update, CHECK_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, []);

  return null;
}
