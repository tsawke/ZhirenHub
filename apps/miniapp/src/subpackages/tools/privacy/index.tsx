import { View } from "@tarojs/components";
import { PageHeader } from "../../../components/ui";
import { privacyContactEmail } from "../../../services/policy";

export default function PrivacyPage() {
  return (
    <View className="page">
      <PageHeader title="隐私保护指引" subtitle="更新日期：2026 年 8 月 3 日" />
      <View className="legal-document">
        <View className="legal-paragraph">
          本指引是致仁Hub小程序开发者（以下简称“开发者”）为处理你的个人信息而制定。致仁Hub由学生个人发起维护，是非官方宿舍匹配工具，不代表南方科技大学或致仁书院。
        </View>
        <View className="section-heading">一、开发者处理的信息</View>
        <View className="legal-paragraph">
          根据法律规定，开发者仅处理实现小程序功能所必要的信息。在取得你的明示同意后，微信云开发会获取当前微信身份标识（OpenID），用于登录、账号绑定、权限和安全校验。
        </View>
        <View className="legal-paragraph">
          开发者收集你的真实姓名和身份证号，用于与管理员依法取得并导入的当届新生名单核验，并将认证资格绑定当前微信账号。身份证原号仅在云函数处理请求时短暂使用，数据库只保存使用独立服务端密钥生成的不可逆哈希及后四位，不会写入公开档案、日志或普通导出。
        </View>
        <View className="legal-paragraph">
          开发者收集你的校园邮箱，用于发送校园邮箱验证码，作为新生身份认证的备用方式。你也可以使用管理员为特定姓名和学号签发的一次性激活码，或申请人工复核；激活码仅保存不可逆哈希、有效期和使用状态。
        </View>
        <View className="legal-paragraph">
          开发者收集你的发布内容，用于保存并向同届已认证新生展示你主动发布的舍友匹配档案。开发者收集你的操作日志，用于记录邀请、组队、收藏、选择不再匹配和举报操作，以实现相关功能、安全审计和争议处理。
        </View>
        <View className="legal-paragraph">
          管理员导入的新生名单还可能包含学号和手机号。完整名单手机号会在管理员本地转换为不可逆哈希，云端仅保存哈希及末四位，用于完整手机号精确搜索；当前版本不调用微信手机号授权接口。你也可以主动填写联系电话作为联系方式。
        </View>
        <View className="legal-paragraph">
          开发者收集你的省份、性别、宿舍匹配偏好、微信号、QQ号及其他自填联系方式，用于展示认证身份、计算匹配度、推荐舍友、限制异性组队和逐步组队。真实姓名和已发布档案仅向有效的同届认证新生展示；联系方式仅按你确认的公开设置展示，且不参与匹配评分。除基本信息外，未填写的匹配偏好不会参与计分。
        </View>
        <View className="legal-paragraph">
          管理员主动使用复制功能时，小程序会将一次性激活码或导出链接写入剪切板，不会读取剪切板中原有的内容。除身份认证专用输入外，请勿在档案、备注或人工复核原因中填写身份证号、医疗诊断、家庭住址等不必要的敏感信息。
        </View>
        <View className="section-heading">二、未成年人保护</View>
        <View className="legal-paragraph">
          若你是14周岁以下的未成年人，你需要和监护人共同仔细阅读本指引，并在征得监护人明示同意后继续使用。开发者将依照法律法规和本指引处理经监护人同意而收集的信息，并保障未成年人在个人信息处理活动中的各项权利。
        </View>
        <View className="section-heading">三、你的权益</View>
        <View className="legal-paragraph">
          {`你可以在“我的”中查阅、更正资料、调整联系方式公开范围、暂停或删除匹配档案，并提交账号删除申请。你也可以发送邮件至${privacyContactEmail}，行使查阅、复制、更正、删除、撤回同意等法定权利，或提出投诉和未成年人个人信息保护相关问题。账号注销申请受理后，开发者承诺在十五个工作日内完成核查和处理。`}
        </View>
        <View className="section-heading">四、开发者对信息的存储</View>
        <View className="legal-paragraph">
          信息存储于腾讯云微信云开发环境；腾讯云邮件推送仅用于发送验证码，当前版本不调用微信手机号接口。除法律法规另有规定外，保存期限为实现处理目的所必要的最短时间。账号删除申请完成后，相关信息将依法删除或匿名化，但法律法规要求保留的必要安全审计记录除外。
        </View>
        <View className="section-heading">五、信息的使用规则</View>
        <View className="legal-paragraph">
          开发者仅在本指引明示的用途内使用所收集的信息，不会将问卷或联系方式用于广告画像。如开发者使用你的信息超出本指引目的或合理范围，开发者将在变更使用目的或范围前再次以邮件方式告知，并征得你的明示同意。
        </View>
        <View className="section-heading">六、信息对外提供</View>
        <View className="legal-paragraph">
          开发者不会出售你的个人信息，不会主动向第三方共享或转让，也不会对外公开披露。如确需共享、转让或公开披露，开发者将依法告知处理目的、信息类型和可能影响，并取得你的单独同意，法律法规另有规定的除外。
        </View>
        <View className="section-heading">七、联系开发者</View>
        <View className="legal-paragraph">
          {`如你认为开发者未遵守上述约定，或有投诉建议、账号注销及未成年人个人信息保护相关问题，可通过邮箱${privacyContactEmail}联系开发者，或者向微信进行投诉。`}
        </View>
      </View>
    </View>
  );
}
