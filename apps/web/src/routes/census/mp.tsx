import { createFileRoute } from '@tanstack/react-router';

function RetiredH5CensusNotice() {
  return (
    <main className="min-h-screen bg-[#f6f1e7] flex items-center justify-center p-6 text-[#2b2118]">
      <section className="max-w-md w-full rounded-2xl border border-[#8b5e3c]/20 bg-white p-6 text-center shadow-xs space-y-3">
        <div className="inline-flex rounded-full bg-[#faf3e6] px-3 py-1 text-xs font-medium text-[#7c3f1c]">
          天天族谱 · 线上采丁升级通知
        </div>
        <h1 className="text-lg font-bold">旧版网页采丁入口已升级</h1>
        <p className="text-sm text-[#6b4e3d] leading-relaxed">
          线上宗亲信息收集现已统一升级为微信小程序扫码入族。请联系家族管理员获取最新「邀请入族」小程序码，审核通过即可直接看谱并补录父母、配偶、兄妹与儿女。
        </p>
      </section>
    </main>
  );
}

export const Route = createFileRoute('/census/mp')({
  component: RetiredH5CensusNotice,
});
