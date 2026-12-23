import { createFileRoute } from "@tanstack/react-router";
import { apiGet, apiHandlers, apiError } from "@/lib/api-route";
import { adminDb, requireAdmin, requireSeason } from "@/lib/mobile-api.server";
import { noticeHistoryInput, noticeHistoryOutput } from "@/lib/notification-history";

export const Route = createFileRoute("/api/public/mobile-notification-history")({
  server: {
    handlers: apiHandlers(apiGet({
      name: "listNotificationHistory",
      cacheControl: "private, no-store",
      input: noticeHistoryInput,
      output: noticeHistoryOutput,
      handler: async ({ userId, input }) => {
        requireAdmin(userId);
        const db = await adminDb();
        const season = await requireSeason(db);
        if (input.seasonId && input.seasonId !== season.id)
          throw apiError(409, "시즌이 바뀌었습니다. 화면을 새로고침해 주세요.");
        const { readNoticeHistory } = await import("@/lib/notification-history.server");
        return readNoticeHistory(db, season, input);
      },
    })),
  },
});
