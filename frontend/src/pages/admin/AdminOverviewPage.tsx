import { useQuery } from '@tanstack/react-query';
import { Clock, Globe, Inbox, Mail, RefreshCw, Shield, Users } from 'lucide-react';
import { api } from '../../lib/api';
import type { NavPage } from '../../types/api';

interface AdminOverviewPageProps {
  onNavigate: (page: NavPage) => void;
}

export function AdminOverviewPage({ onNavigate }: AdminOverviewPageProps) {
  const statsQuery = useQuery({
    queryKey: ['admin-stats'],
    queryFn: api.stats,
    refetchInterval: 15_000,
  });

  const st = statsQuery.data;

  const cards = [
    { label: '活跃邮箱', value: st?.active_mailboxes ?? 0, sub: `累计 ${st?.total_mailboxes ?? 0}`, icon: <Mail className="h-5 w-5 text-indigo-500" /> },
    {
      label: '当前存储邮件',
      value: st?.total_emails ?? 0,
      sub: `历史累计收件 ${(st?.total_emails_received ?? st?.total_emails ?? 0).toLocaleString()}`,
      icon: <Inbox className="h-5 w-5 text-emerald-500" />,
    },
    { label: '活跃域名', value: st?.active_domains ?? 0, sub: `待验证 ${st?.pending_domains ?? 0}`, icon: <Globe className="h-5 w-5 text-sky-500" /> },
    { label: '活跃账户', value: st?.total_accounts ?? 0, sub: '含管理员与用户', icon: <Users className="h-5 w-5 text-amber-500" /> },
  ];

  return (
    <div className="h-full overflow-y-auto p-5 sm:p-6">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">系统概览</h1>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              实时平台容量与资源运行指标（带 15 秒缓存防穿透保护）
            </p>
          </div>
          <button
            type="button"
            onClick={() => statsQuery.refetch()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium ds-card text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${statsQuery.isFetching ? 'animate-spin text-indigo-500' : ''}`} />
            <span>刷新数据</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {cards.map((card) => (
            <div
              key={card.label}
              className="p-5 rounded-2xl ds-card space-y-3"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{card.label}</span>
                <div className="h-9 w-9 rounded-xl bg-slate-50 dark:bg-slate-800/80 flex items-center justify-center">
                  {card.icon}
                </div>
              </div>
              <div className="text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                {card.value.toLocaleString()}
              </div>
              <div className="text-[11px] text-slate-400">{card.sub}</div>
            </div>
          ))}
        </div>

        {/* 快捷管理入口 */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            { page: 'admin-catchall' as NavPage, title: 'Catch-all 收件中心', desc: '查看与清理未知地址收到的邮件', icon: <Inbox className="h-4 w-4 text-indigo-500" /> },
            { page: 'admin-accounts' as NavPage, title: '账户与永久额度', desc: '创建账号、升降管理员与调整配额', icon: <Users className="h-4 w-4 text-emerald-500" /> },
            { page: 'admin-domains' as NavPage, title: '域名池运维', desc: 'MX 快捷导入、停用启用与级联删除', icon: <Shield className="h-4 w-4 text-amber-500" /> },
            { page: 'admin-settings' as NavPage, title: '系统参数设置', desc: '品牌、限速开关、TTL、词库与保留词', icon: <Clock className="h-4 w-4 text-sky-500" /> },
          ].map((item) => (
            <button
              key={item.page}
              type="button"
              onClick={() => onNavigate(item.page)}
              className="text-left p-4 rounded-2xl ds-card hover:border-indigo-400 dark:hover:border-indigo-700 transition-colors cursor-pointer space-y-1.5"
            >
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                {item.icon}
                <span>{item.title}</span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">{item.desc}</p>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
