import React from "react";
import { Button, Input, MovableArea, MovableView, Slider, View } from "@tarojs/components";
import { formatMinute, type ChoiceOption } from "@zhiren-hub/contracts/questionnaire";
import type {
  ContactMethodType,
  ContactSettings,
  TagSelection,
  TimeRange
} from "@zhiren-hub/contracts/types";

export function ChoiceChips({
  options,
  value,
  onChange,
  multiple = true
}: {
  options: ChoiceOption[];
  value: string[];
  onChange: (value: string[]) => void;
  multiple?: boolean;
}) {
  function toggle(optionId: string) {
    if (!multiple) return onChange(value.includes(optionId) ? [] : [optionId]);
    onChange(value.includes(optionId) ? value.filter((id) => id !== optionId) : [...value, optionId]);
  }
  return (
    <View className="chip-list">
      {options.map((option) => (
        <Button
          key={option.id}
          className={`choice-chip ${value.includes(option.id) ? "selected" : ""}`}
          onClick={() => toggle(option.id)}
        >
          {option.label}
        </Button>
      ))}
    </View>
  );
}

export function TagPicker({
  options,
  value,
  onChange,
  allowCustom = true
}: {
  options: ChoiceOption[];
  value: TagSelection;
  onChange: (value: TagSelection) => void;
  allowCustom?: boolean;
}) {
  const [draft, setDraft] = React.useState("");
  function addCustom() {
    const tag = draft.trim().slice(0, 20);
    if (!tag || value.customTags.includes(tag) || value.customTags.length >= 10) return;
    onChange({ ...value, customTags: [...value.customTags, tag] });
    setDraft("");
  }
  return (
    <View>
      <ChoiceChips
        options={options}
        value={value.optionIds}
        onChange={(optionIds) => onChange({ ...value, optionIds })}
      />
      {value.customTags.length > 0 && (
        <View className="chip-list custom-tags">
          {value.customTags.map((tag) => (
            <Button
              key={tag}
              className="choice-chip selected removable"
              onClick={() =>
                onChange({ ...value, customTags: value.customTags.filter((item) => item !== tag) })
              }
            >
              {tag} ×
            </Button>
          ))}
        </View>
      )}
      {allowCustom && (
        <View className="inline-input">
          <Input
            className="input"
            value={draft}
            maxlength={20}
            placeholder="添加自定义标签"
            onInput={(event) => setDraft(event.detail.value)}
            onConfirm={addCustom}
          />
          <Button className="button compact secondary" disabled={!draft.trim()} onClick={addCustom}>
            添加
          </Button>
        </View>
      )}
    </View>
  );
}

const TRACK_WIDTH = 300;
const HANDLE_WIDTH = 28;
const TRAVEL = TRACK_WIDTH - HANDLE_WIDTH;

export function RangeSlider({
  label,
  value,
  defaultValue,
  min,
  max,
  step = 15,
  onChange
}: {
  label: string;
  value?: TimeRange;
  defaultValue: TimeRange;
  min: number;
  max: number;
  step?: number;
  onChange: (range: TimeRange | undefined) => void;
}) {
  const toX = (minute: number) => ((minute - min) / (max - min)) * TRAVEL;
  const toMinute = (x: number) =>
    Math.round((min + (Math.max(0, Math.min(TRAVEL, x)) / TRAVEL) * (max - min)) / step) * step;
  if (!value)
    return (
      <View className="range-field split-row">
        <View className="field-label">{label}</View>
        <Button className="button compact secondary" onClick={() => onChange(defaultValue)}>
          填写
        </Button>
      </View>
    );
  const startX = toX(value.startMinute);
  const endX = toX(value.endMinute);
  return (
    <View className="range-field">
      <View className="split-row range-label">
        <View className="field-label">{label}</View>
        <View className="range-value">
          {formatMinute(value.startMinute)} – {formatMinute(value.endMinute)}
        </View>
      </View>
      <MovableArea className="range-area" style={{ width: `${TRACK_WIDTH}px` }}>
        <View className="range-rail" />
        <View
          className="range-selection"
          style={{ left: `${startX + HANDLE_WIDTH / 2}px`, width: `${Math.max(0, endX - startX)}px` }}
        />
        <MovableView
          className="range-handle"
          direction="horizontal"
          x={startX}
          damping={60}
          onChange={(event) => {
            const minute = Math.min(toMinute(event.detail.x), value.endMinute);
            if (minute !== value.startMinute) onChange({ ...value, startMinute: minute });
          }}
        />
        <MovableView
          className="range-handle end"
          direction="horizontal"
          x={endX}
          damping={60}
          onChange={(event) => {
            const minute = Math.max(toMinute(event.detail.x), value.startMinute);
            if (minute !== value.endMinute) onChange({ ...value, endMinute: minute });
          }}
        />
      </MovableArea>
      <Button className="button compact secondary" onClick={() => onChange(undefined)}>
        清除该项
      </Button>
    </View>
  );
}

export function FieldSlider({
  label,
  value,
  defaultValue,
  min,
  max,
  step = 1,
  suffix = "",
  onChange
}: {
  label: string;
  value?: number;
  defaultValue: number;
  min: number;
  max: number;
  step?: number;
  suffix?: string;
  onChange: (value: number | undefined) => void;
}) {
  if (value === undefined)
    return (
      <View className="slider-field split-row">
        <View className="field-label">{label}</View>
        <Button className="button compact secondary" onClick={() => onChange(defaultValue)}>
          填写
        </Button>
      </View>
    );
  return (
    <View className="slider-field">
      <View className="split-row">
        <View className="field-label">{label}</View>
        <View className="range-value">
          {value}
          {suffix}
        </View>
      </View>
      <Slider
        min={min}
        max={max}
        step={step}
        value={value}
        activeColor="#1F6F5F"
        backgroundColor="#DCE5E1"
        blockColor="#FFFFFF"
        blockSize={24}
        onChange={(event) => onChange(event.detail.value)}
      />
      <Button className="button compact secondary" onClick={() => onChange(undefined)}>
        清除该项
      </Button>
    </View>
  );
}

export function SwitchRow({
  label,
  value,
  trueLabel = "是",
  falseLabel = "否",
  onChange
}: {
  label: string;
  value?: boolean;
  trueLabel?: string;
  falseLabel?: string;
  onChange: (value: boolean | undefined) => void;
}) {
  return (
    <View className="switch-row">
      <View>{label}</View>
      <View className="chip-list">
        <Button
          className={`choice-chip ${value === undefined ? "selected" : ""}`}
          onClick={() => onChange(undefined)}
        >
          未填写
        </Button>
        <Button className={`choice-chip ${value === true ? "selected" : ""}`} onClick={() => onChange(true)}>
          {trueLabel}
        </Button>
        <Button
          className={`choice-chip ${value === false ? "selected" : ""}`}
          onClick={() => onChange(false)}
        >
          {falseLabel}
        </Button>
      </View>
    </View>
  );
}

const contactMeta: Array<{ type: ContactMethodType; label: string; placeholder: string }> = [
  { type: "WECHAT", label: "微信", placeholder: "微信号" },
  { type: "QQ", label: "QQ", placeholder: "QQ 号" },
  { type: "PHONE", label: "联系电话（可不填）", placeholder: "手机号" },
  { type: "OTHER", label: "其他", placeholder: "账号或链接" }
];

export function ContactEditor({
  value,
  onChange
}: {
  value: ContactSettings;
  onChange: (value: ContactSettings) => void;
}) {
  const methodByType = new Map(value.methods.map((method) => [method.type, method]));
  function update(type: ContactMethodType, nextValue: string, label?: string) {
    const nextMethods = value.methods.filter((method) => method.type !== type);
    if (nextValue.trim())
      nextMethods.push({ type, value: nextValue, ...(type === "OTHER" ? { label: label || "其他" } : {}) });
    const preferredType = nextMethods.some((method) => method.type === value.preferredType)
      ? value.preferredType
      : (nextMethods[0]?.type ?? null);
    onChange({ ...value, methods: nextMethods, preferredType });
  }
  return (
    <View>
      {contactMeta.map((meta) => {
        const method = methodByType.get(meta.type);
        return (
          <View className="contact-field" key={meta.type}>
            <View className="field-label">{meta.label}</View>
            {meta.type === "OTHER" && (
              <Input
                className="input contact-label"
                value={method?.label ?? ""}
                maxlength={20}
                placeholder="方式名称，如邮箱"
                onInput={(event) => update(meta.type, method?.value ?? "", event.detail.value)}
              />
            )}
            <Input
              className="input"
              value={method?.value ?? ""}
              maxlength={120}
              placeholder={meta.placeholder}
              onInput={(event) => update(meta.type, event.detail.value, method?.label)}
            />
          </View>
        );
      })}
      <View className="field-label preferred-label">优先联系方式</View>
      <View className="chip-list">
        {value.methods.map((method) => (
          <Button
            key={method.type}
            className={`choice-chip ${value.preferredType === method.type ? "selected" : ""}`}
            onClick={() => onChange({ ...value, preferredType: method.type })}
          >
            {method.type === "OTHER"
              ? method.label || "其他"
              : contactMeta.find((item) => item.type === method.type)?.label}
          </Button>
        ))}
      </View>
      <View className="field-label preferred-label">联系方式可见范围</View>
      <View className="chip-list">
        <Button
          className={`choice-chip ${
            value.visibility === "VERIFIED_FRESHMEN" && value.consentedAt ? "selected" : ""
          }`}
          onClick={() =>
            onChange({
              ...value,
              visibility: "VERIFIED_FRESHMEN",
              consentedAt: new Date().toISOString()
            })
          }
        >
          向已认证同届新生公开
        </Button>
        <Button
          className={`choice-chip ${value.visibility === "HIDDEN" ? "selected" : ""}`}
          onClick={() =>
            onChange({
              ...value,
              visibility: "HIDDEN",
              consentedAt: null
            })
          }
        >
          保持隐藏
        </Button>
      </View>
      <View className="section-description">
        发布前必须明确选择。公开后仅同届认证新生可见；任一方选择不再匹配后会立即隐藏。
      </View>
    </View>
  );
}
