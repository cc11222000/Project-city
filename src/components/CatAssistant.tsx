import React, { useMemo, useState } from 'react';
import { AlertCircle, Clock, CalendarClock, X } from 'lucide-react';
import { CatReminderItem } from '../types/projectCity';

interface CatAssistantProps {
  reminders: CatReminderItem[];
  onSelectReminder: (item: CatReminderItem) => void;
}

export const CatAssistant: React.FC<CatAssistantProps> = ({
  reminders,
  onSelectReminder,
}) => {
  const [open, setOpen] = useState(false);

  const grouped = useMemo(() => {
    const overdue = reminders.filter((r) => r.kind === 'overdue');
    const dueSoon = reminders.filter((r) => r.kind === 'dueSoon');
    const missingHours = reminders.filter((r) => r.kind === 'missingHours');
    return { overdue, dueSoon, missingHours };
  }, [reminders]);

  const summaryParts: string[] = [];
  if (grouped.overdue.length > 0) summaryParts.push(`逾期 ${grouped.overdue.length}`);
  if (grouped.dueSoon.length > 0) summaryParts.push(`近期到期 ${grouped.dueSoon.length}`);
  if (grouped.missingHours.length > 0) summaryParts.push(`工時待補 ${grouped.missingHours.length}`);

  const bubbleText =
    summaryParts.length > 0 ? summaryParts.join(' · ') : '今日尚無緊急提醒';

  return (
    <div className="fixed right-3 bottom-[84px] md:bottom-5 md:right-5 z-30 flex flex-col items-end gap-2">
      {/* Expanded Reminder Popover */}
      {open && (
        <div className="w-[310px] sm:w-[340px] max-h-[60vh] flex flex-col rounded-3xl bg-white dark:bg-[#232E42] text-[#2B2D2F] dark:text-[#F3F5F8] border border-black/10 dark:border-white/12 shadow-2xl overflow-hidden">
          <div className="shrink-0 flex items-center justify-between px-4 py-3 border-b border-black/8 dark:border-white/10 bg-[#FAF9F6] dark:bg-[#1E293D]">
            <div>
              <h3 className="text-sm font-bold">小橘助理提醒</h3>
              <p className="text-[11px] text-[#6E7278] dark:text-[#A2AFC2]">
                點擊任一項目可直接前往處理
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="w-8 h-8 rounded-xl flex items-center justify-center hover:bg-black/6 dark:hover:bg-white/10"
              aria-label="關閉貓咪提醒"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-3">
            {reminders.length === 0 ? (
              <div className="py-6 text-center text-xs text-[#6E7278] dark:text-[#A2AFC2]">
                目前沒有逾期、3 天內到期或工時待補項目，繼續保持節奏。
              </div>
            ) : (
              <>
                {grouped.overdue.length > 0 && (
                  <section className="space-y-1.5">
                    <p className="px-1 text-[11px] font-bold text-[#D1644B] inline-flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5" />
                      逾期未完成（{grouped.overdue.length}）
                    </p>
                    {grouped.overdue.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          onSelectReminder(item);
                          setOpen(false);
                        }}
                        className="w-full text-left rounded-2xl bg-[#FDF4F1] dark:bg-[#3A282D] px-3 py-2 hover:opacity-90 transition-opacity"
                      >
                        <p className="text-xs font-bold truncate">{item.title}</p>
                        <p className="text-[11px] text-[#B85039] dark:text-[#F4A693] truncate">
                          {item.subtitle}
                        </p>
                      </button>
                    ))}
                  </section>
                )}

                {grouped.dueSoon.length > 0 && (
                  <section className="space-y-1.5">
                    <p className="px-1 text-[11px] font-bold text-[#E69C6C] inline-flex items-center gap-1">
                      <CalendarClock className="w-3.5 h-3.5" />
                      今日與 3 天內到期（{grouped.dueSoon.length}）
                    </p>
                    {grouped.dueSoon.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          onSelectReminder(item);
                          setOpen(false);
                        }}
                        className="w-full text-left rounded-2xl bg-[#FBF5EC] dark:bg-[#34302A] px-3 py-2 hover:opacity-90 transition-opacity"
                      >
                        <p className="text-xs font-bold truncate">{item.title}</p>
                        <p className="text-[11px] text-[#8E6542] dark:text-[#ECC29B] truncate">
                          {item.subtitle}
                        </p>
                      </button>
                    ))}
                  </section>
                )}

                {grouped.missingHours.length > 0 && (
                  <section className="space-y-1.5">
                    <p className="px-1 text-[11px] font-bold text-[#5CA6A8] inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />
                      已完成但工時待補（{grouped.missingHours.length}）
                    </p>
                    {grouped.missingHours.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          onSelectReminder(item);
                          setOpen(false);
                        }}
                        className="w-full text-left rounded-2xl bg-[#F2F8F8] dark:bg-[#233744] px-3 py-2 hover:opacity-90 transition-opacity"
                      >
                        <p className="text-xs font-bold truncate">{item.title}</p>
                        <p className="text-[11px] text-[#4C8789] dark:text-[#96D0D2] truncate">
                          {item.subtitle}
                        </p>
                      </button>
                    ))}
                  </section>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* Cat Avatar + Compact Speech Bubble */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="group flex items-end gap-2 focus:outline-none"
        aria-label={`貓咪助理提醒：${bubbleText}`}
      >
        <div className="hidden sm:block max-w-[230px] rounded-2xl rounded-br-sm bg-white dark:bg-[#232E42] text-[#2B2D2F] dark:text-[#F3F5F8] border border-black/10 dark:border-white/14 px-3 py-2 shadow-md text-xs font-semibold leading-snug text-right">
          {bubbleText}
        </div>

        <div className="relative w-12 h-12 rounded-2xl bg-white dark:bg-[#232E42] border border-black/10 dark:border-white/15 shadow-md flex items-center justify-center group-hover:scale-105 active:scale-95 transition-transform">
          {/* Matte Clay Miniature Cat SVG */}
          <svg width="36" height="36" viewBox="0 0 48 48" aria-hidden="true">
            {/* Ears */}
            <path d="M12 20 L14 8 L22 15 Z" fill="#E69C6C" />
            <path d="M36 20 L34 8 L26 15 Z" fill="#E69C6C" />
            <path d="M14.5 17.5 L15.5 11.5 L19.8 15.2 Z" fill="#F6D5BE" />
            <path d="M33.5 17.5 L32.5 11.5 L28.2 15.2 Z" fill="#F6D5BE" />
            {/* Rounded clay head & body */}
            <ellipse cx="24" cy="34" rx="13" ry="10" fill="#F4EDE2" />
            <circle cx="24" cy="23" r="12" fill="#F7F1E8" />
            {/* Ginger forehead patch */}
            <path d="M17 13 Q24 10 31 13 Q27 18 24 17 Q21 18 17 13 Z" fill="#E69C6C" />
            {/* Eyes */}
            <circle cx="19.5" cy="23.5" r="1.8" fill="#3A3B3C" />
            <circle cx="28.5" cy="23.5" r="1.8" fill="#3A3B3C" />
            {/* Nose & gentle smile */}
            <polygon points="24,25.5 22.6,27 25.4,27" fill="#E08B6B" />
            <path
              d="M21.5 28.2 Q24 30 26.5 28.2"
              fill="none"
              stroke="#3A3B3C"
              strokeWidth="1.4"
              strokeLinecap="round"
            />
            {/* Collar */}
            <path
              d="M16 32 Q24 35 32 32"
              fill="none"
              stroke="#5CA6A8"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
          </svg>
          {reminders.length > 0 && (
            <span className="absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1 rounded-full bg-[#E69C6C] text-white text-[11px] font-bold font-mono-num flex items-center justify-center shadow">
              {reminders.length}
            </span>
          )}
        </div>
      </button>
    </div>
  );
};
