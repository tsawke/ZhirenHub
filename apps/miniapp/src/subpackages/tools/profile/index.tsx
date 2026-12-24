import React from "react";
import Taro from "@tarojs/taro";
import { Button, Input, Textarea, View } from "@tarojs/components";
import { EMPTY_CONTACT_SETTINGS, normalizeContactSettings } from "@zhiren-hub/contracts/questionnaire";
import type { ContactSettings } from "@zhiren-hub/contracts/types";
import { ContactEditor } from "../../../components/forms";
import { LoadingBlock, PageHeader, Section, StatePanel } from "../../../components/ui";
import { api } from "../../../services/api";

const verificationLabels: Record<string, string> = {
  VERIFIED: "当届新生已认证",
  DEMO_VERIFIED: "演示身份已认证",
  UNVERIFIED: "新生身份未认证"
};

export default function ProfilePage() {
  const [me, setMe] = React.useState<any>(null);
  const [form, setForm] = React.useState({ intro: "", intendedMajor: "" });
  const [contacts, setContacts] = React.useState<ContactSettings>(EMPTY_CONTACT_SETTINGS);
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState("");

  async function load() {
    setLoading(true);
    setError("");
    try {
      const [next, roommateProfile] = await Promise.all([api.me(), api.roommateProfile().catch(() => null)]);
      setMe(next);
      setForm({
        intro: roommateProfile?.answers?.intro ?? next.studentProfile?.intro ?? "",
        intendedMajor: roommateProfile?.answers?.intendedMajor ?? next.studentProfile?.intendedMajor ?? ""
      });
      setContacts(normalizeContactSettings(next.studentProfile?.contactSettings));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "资料加载失败");
    } finally {
      setLoading(false);
    }
  }

  React.useEffect(() => {
    void load();
  }, []);

  function update(key: keyof typeof form, value: string) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function save() {
    setSaving(true);
    setError("");
    try {
      await api.patchMe({ ...form, contactSettings: contacts });
      Taro.showToast({ title: "资料已保存", icon: "success" });
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "保存失败");
    } finally {
      setSaving(false);
    }
  }

  if (loading)
    return (
      <View className="page">
        <PageHeader title="个人资料" subtitle="读取身份与联系方式" />
        <LoadingBlock rows={6} />
      </View>
    );
  if (!me)
    return (
      <View className="page">
        <PageHeader title="个人资料" />
        <StatePanel tone="error" actionLabel="重试" onAction={() => void load()}>
          {error || "资料不存在"}
        </StatePanel>
      </View>
    );

  return (
    <View className="page">
      <PageHeader
        title={me.studentProfile?.realName ?? me.user.displayName}
        subtitle={`${verificationLabels[me.studentProfile?.verificationStatus] ?? "新生身份未认证"} · ${me.studentProfile?.maskedPhone ?? "未绑定手机号"}`}
      />
      {error && <StatePanel tone="error">{error}</StatePanel>}
      <Section title="基础资料" description="以下内容与舍友匹配档案保持同步。">
        <View className="label">真实姓名</View>
        <View className="readonly-field">{me.studentProfile?.realName ?? "认证后显示"}</View>
        <View className="label">书院</View>
        <View className="readonly-field">致仁书院</View>
        <View className="label">意向专业</View>
        <Input
          className="input"
          maxlength={80}
          value={form.intendedMajor}
          onInput={(event) => update("intendedMajor", event.detail.value)}
        />
        <View className="label">简介</View>
        <Textarea
          className="input textarea"
          maxlength={600}
          value={form.intro}
          onInput={(event) => update("intro", event.detail.value)}
        />
      </Section>
      <Section title="联系方式" description="向已认证当届新生公开时，大厅显示首选方式，详情显示全部方式。">
        <ContactEditor value={contacts} onChange={setContacts} />
      </Section>
      <Button className="button" loading={saving} disabled={saving} onClick={save}>
        保存资料
      </Button>
    </View>
  );
}
