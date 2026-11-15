"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, RefreshCw } from "lucide-react";
import {
  DEFAULT_JPY_PER_CNY,
  getJpyPerCny,
  getJpyPerCnyRateDate,
  refreshJpyPerCnyFromMarket,
} from "@/lib/fx";

export function FxSettingsView() {
  const [rate, setRate] = useState(DEFAULT_JPY_PER_CNY);
  const [rateDate, setRateDate] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(false);

  const syncDisplay = useCallback(() => {
    setRate(getJpyPerCny());
    setRateDate(getJpyPerCnyRateDate());
  }, []);

  useEffect(() => {
    syncDisplay();
    window.addEventListener("finance-fx-changed", syncDisplay);
    return () => window.removeEventListener("finance-fx-changed", syncDisplay);
  }, [syncDisplay]);

  const refresh = async () => {
    setRefreshing(true);
    setError(false);
    try {
      await refreshJpyPerCnyFromMarket();
      syncDisplay();
    } catch {
      setError(true);
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <>
      <header className="mb-6">
        <Link
          href="/settings"
          className="mb-3 inline-flex items-center gap-1 text-sm text-stone-500 hover:text-stone-800 dark:hover:text-stone-200"
        >
          <ArrowLeft className="h-4 w-4" />
          返回设置
        </Link>
        <h1 className="text-2xl font-bold tracking-tight">汇率设置</h1>
        <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
          自动获取免费的外汇市场中间汇率，用于资产换算与统计。
        </p>
      </header>

      <section className="space-y-4 rounded-2xl border border-stone-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900 sm:p-6">
        <div>
          <p className="text-sm text-stone-500 dark:text-stone-400">
            1 人民币（CNY）折合
          </p>
          <p className="mt-1 text-3xl font-bold tabular-nums">
            {rate.toFixed(4)} <span className="text-xl">日元（JPY）</span>
          </p>
          <p className="mt-2 text-xs text-stone-500 dark:text-stone-400">
            {rateDate ? `汇率日期：${rateDate}` : "尚未获取在线汇率，当前使用默认值"}
          </p>
        </div>

        <p className="text-xs leading-5 text-stone-500 dark:text-stone-400">
          数据来自 Frankfurter 提供的每日市场中间汇率，无需 API Key。汇率会在打开应用时及应用运行期间自动检查；周末或节假日沿用最近一个工作日的数据。网络不可用时继续使用上次成功获取的汇率。
        </p>

        {error ? (
          <p className="text-sm text-amber-700 dark:text-amber-400">
            暂时无法获取最新汇率，仍在使用当前缓存值。
          </p>
        ) : null}

        <button
          type="button"
          onClick={() => void refresh()}
          disabled={refreshing}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60 dark:bg-emerald-500 dark:hover:bg-emerald-600"
        >
          <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
          {refreshing ? "正在更新…" : "立即更新汇率"}
        </button>
      </section>
    </>
  );
}
