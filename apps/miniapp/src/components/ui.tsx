import React from "react";
import Taro from "@tarojs/taro";
import { Button, View } from "@tarojs/components";

export function PageHeader({
  title,
  subtitle,
  trailing
}: {
  title: string;
  subtitle?: string;
  trailing?: React.ReactNode;
}) {
  return (
    <View className="page-header">
      <View className="page-header-copy">
        <View className="page-title">{title}</View>
        {subtitle && <View className="page-subtitle">{subtitle}</View>}
      </View>
      {trailing && <View className="page-header-trailing">{trailing}</View>}
    </View>
  );
}

export function SegmentedTabs<T extends string>({
  value,
  items,
  onChange
}: {
  value: T;
  items: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
}) {
  return (
    <View className="segmented" role="tablist">
      {items.map((item) => (
        <Button
          key={item.value}
          className={`segment ${value === item.value ? "active" : ""}`}
          onClick={() => onChange(item.value)}
        >
          {item.label}
        </Button>
      ))}
    </View>
  );
}

export function LoadingBlock({ rows = 3 }: { rows?: number }) {
  return (
    <View className="skeleton" aria-label="加载中">
      {Array.from({ length: rows }, (_, index) => (
        <View className="skeleton-line" key={index} />
      ))}
    </View>
  );
}

export function StatePanel({
  tone = "empty",
  children,
  actionLabel,
  onAction
}: {
  tone?: "empty" | "error" | "notice";
  children: React.ReactNode;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View className={`state-panel ${tone}`}>
      <View>{children}</View>
      {actionLabel && onAction && (
        <Button className="button compact secondary" onClick={onAction}>
          {actionLabel}
        </Button>
      )}
    </View>
  );
}

export function Section({
  title,
  description,
  children
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <View className="form-section">
      <View className="section-heading">{title}</View>
      {description && <View className="section-description">{description}</View>}
      {children}
    </View>
  );
}

export function ComingSoon({ title }: { title: string }) {
  return (
    <View className="page">
      <PageHeader title={title} subtitle="该模块暂未面向用户开放" />
      <View className="form-section coming-soon-band">
        <View className="section-heading">敬请期待</View>
        <View className="section-description">
          当前版本专注宿舍匹配。现有数据和功能实现会继续保留，完成验收后再逐步开放。
        </View>
        <Button
          className="button"
          onClick={() => Taro.switchTab({ url: "/pages/matching/index" })}
        >
          返回宿舍匹配
        </Button>
      </View>
    </View>
  );
}
