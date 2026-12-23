import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod/v4";
import { noticeHistoryInput } from "./notification-history";
import { authorizeImweb } from "./imweb-orders.server";
import { requireSeason } from "./mobile-api.server";
import { readNoticeHistory } from "./notification-history.server";

export const getNoticeHistory = createServerFn({ method: "POST" })
  .inputValidator((value: unknown) => noticeHistoryInput.extend({ password: z.string().min(1) }).parse(value))
  .handler(async ({ data: { password, ...input } }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const { db, seasonId } = await authorizeImweb(password, true);
    const season = await requireSeason(db);
    if (season.id !== seasonId || (input.seasonId && input.seasonId !== season.id))
      throw new Error("시즌이 바뀌었습니다. 화면을 새로고침해 주세요.");
    return readNoticeHistory(db, season, input);
  });
