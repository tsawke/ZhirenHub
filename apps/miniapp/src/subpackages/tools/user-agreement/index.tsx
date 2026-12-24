import { View } from "@tarojs/components";
import { PageHeader } from "../../../components/ui";
import { privacyContactEmail } from "../../../services/policy";

export default function UserAgreementPage() {
  return (
    <View className="page">
      <PageHeader title="用户服务协议" subtitle="更新日期：2026 年 8 月 3 日" />
      <View className="legal-document">
        <View className="section-heading">一、服务说明</View>
        <View className="legal-paragraph">
          致仁Hub
          是学生个人发起的非官方工具，当前提供当届致仁书院新生的舍友偏好匹配、同学搜索、邀请和逐步组队。匹配分数仅供沟通参考，不代表学校分寝结果或任何承诺。
        </View>
        <View className="section-heading">二、账号与资格</View>
        <View className="legal-paragraph">
          你应使用本人真实姓名和身份证号完成当届新生名单验证，也可以使用校园邮箱验证码、管理员签发的一次性新生激活码或人工复核。认证成功后，该资格与当前微信身份唯一绑定；激活码不得转让、冒用或重复使用。资格过期、停用或存在违规行为时，我们可限制相关功能。
        </View>
        <View className="section-heading">三、发布与互动规范</View>
        <View className="legal-paragraph">
          你应保证资料真实、必要且合法。除身份认证专用输入外，不得在档案、备注或复核原因中填写身份证号、医疗诊断、家庭住址等不必要的敏感信息，不得发布歧视、骚扰、欺诈、违法内容或冒用他人联系方式。请在组队前自行核实信息并谨慎沟通。
        </View>
        <View className="section-heading">四、管理与处置</View>
        <View className="legal-paragraph">
          对举报、异常访问和违反本协议的行为，运营者可隐藏资料、撤销邀请、停用资格或账号，并保留必要审计记录。管理员操作受权限控制并记录原因；普通资格码管理员无权新增、修改或提升其他管理员。
        </View>
        <View className="section-heading">五、服务变更与责任边界</View>
        <View className="legal-paragraph">
          服务可能因维护、云服务故障或学校安排变化而调整。我们会尽力保障可用性与数据安全，但用户应自行判断匹配建议并对沟通结果负责。涉及住宿安排时，以学校通知为准。
        </View>
        <View className="section-heading">六、联系</View>
        <View className="legal-paragraph">
          {`勾选同意并使用服务表示你理解并接受本协议及《隐私保护指引》。问题、投诉或账号删除申请可在小程序内提交，或发送至${privacyContactEmail}。`}
        </View>
      </View>
    </View>
  );
}
