/**
 * 校验器的统一返回结构。
 *
 * 所有校验器（动态语义、泛化词、风险规则）都返回 Issue[]，不返回字符串：
 * UI 需要按 shotId 定位、按 field 高亮、按 autoFix 派发一键修复，
 * 拼好的句子在这三件事上都用不了。
 */
export type IssueLevel = 'error' | 'warning' | 'info';

/** 一键修复：UI 拿到 action + payload 就能改写对应 Shot 字段并重编译。 */
export type IssueAutoFix = {
  label: string;
  action: string;
  payload?: Record<string, unknown>;
};

export type Issue = {
  level: IssueLevel;
  /** 稳定的规则标识，便于测试与埋点，不随文案改动 */
  code: string;
  shotId: string | null;
  field: string;
  message: string;
  autoFix?: IssueAutoFix;
};

export const hasError = (issues: Issue[]) => issues.some((issue) => issue.level === 'error');

export const issuesForShot = (issues: Issue[], shotId: string) =>
  issues.filter((issue) => issue.shotId === shotId);
