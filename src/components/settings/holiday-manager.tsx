"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useStore } from "@/lib/store";

type HolidayRow = { day: string; name: string };

export function HolidayManager() {
  const { holidays, refreshHolidays } = useStore();
  const [year, setYear] = useState(2026);
  const [rows, setRows] = useState<HolidayRow[]>([]);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async (y: number) => {
    try {
      const res = await fetch("/api/holidays");
      const d = (await res.json()) as { holidays?: Record<string, string> };
      const all = d?.holidays ?? {};
      const list = Object.keys(all)
        .filter((k) => k.startsWith(`${y}-`))
        .map((k) => ({ day: k.slice(5), name: all[k] }))
        .sort((a, b) => a.day.localeCompare(b.day));
      setRows(list);
    } catch {
      setRows([]);
    }
    setMsg(null);
  }, []);

  useEffect(() => {
    load(year);
  }, [year, load, holidays.size]);

  const save = async () => {
    const valid = rows.filter(
      (r) => /^\d{2}-\d{2}$/.test(r.day) && r.name.trim()
    );
    setSaving(true);
    try {
      const res = await fetch("/api/holidays", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ year, items: valid }),
      });
      const d = await res.json();
      if (!res.ok || !d.ok) throw new Error(d.error ?? "保存失败");
      setMsg(`已保存 ${year} 年 ${valid.length} 个节假日`);
      await refreshHolidays();
    } catch (e) {
      setMsg(`保存失败：${(e as Error).message}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <CardContent className="p-5">
        <div className="mb-1 flex items-center justify-between">
          <div className="text-sm font-medium">法定节假日配置（三倍工资）</div>
        </div>
        <div className="mb-3 text-xs text-muted-foreground">
          节假日工资 = 基本工资 ÷ 当月计薪出勤 × 节假日上班天数 × 2，计入实发。
          当前数据库已有 {holidays.size} 天节假日配置。
        </div>
        <div className="mb-3 flex items-center gap-2">
          <label className="text-xs text-muted-foreground">年份</label>
          <input
            type="number"
            className="w-28 rounded-md border border-white/10 bg-transparent px-2 py-1 text-sm"
            value={year}
            onChange={(e) => setYear(Number(e.target.value) || 2026)}
          />
          <Button variant="ghost" size="sm" onClick={() => load(year)}>
            刷新
          </Button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs text-muted-foreground">
                <th className="px-3 py-2 text-left font-medium">日期（MM-DD）</th>
                <th className="px-3 py-2 text-left font-medium">名称</th>
                <th className="px-2 py-2" />
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className="border-t border-border/60">
                  <td className="px-2 py-1.5">
                    <input
                      className="w-24 rounded-md border border-white/10 bg-transparent px-2 py-1 text-sm font-mono"
                      value={r.day}
                      placeholder="MM-DD"
                      onChange={(e) =>
                        setRows((list) =>
                          list.map((x, j) =>
                            j === i ? { ...x, day: e.target.value } : x
                          )
                        )
                      }
                    />
                  </td>
                  <td className="px-2 py-1.5">
                    <input
                      className="w-40 rounded-md border border-white/10 bg-transparent px-2 py-1 text-sm"
                      value={r.name}
                      onChange={(e) =>
                        setRows((list) =>
                          list.map((x, j) =>
                            j === i ? { ...x, name: e.target.value } : x
                          )
                        )
                      }
                    />
                  </td>
                  <td className="px-2 py-1.5 text-right">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        setRows((list) => list.filter((_, j) => j !== i))
                      }
                    >
                      删除
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-3 flex items-center gap-2">
          <Button
            size="sm"
            onClick={() => setRows((list) => [...list, { day: "", name: "" }])}
          >
            + 添加节假日
          </Button>
          <Button size="sm" onClick={save} disabled={saving}>
            {saving ? "保存中…" : "保存本年配置"}
          </Button>
          {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
        </div>
      </CardContent>
    </Card>
  );
}