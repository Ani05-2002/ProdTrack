import { useEffect, useState } from "react";
import {
  Box,
  Paper,
  Typography,
  Button,
} from "@mui/material";
import apiRequest from "../lib/api.js";
import { useToast } from "../components/ToastProvider.jsx";

import ErrorOutlineRoundedIcon from "@mui/icons-material/ErrorOutlineRounded";
import MenuBookRoundedIcon from "@mui/icons-material/MenuBookRounded";
import CheckCircleRoundedIcon from "@mui/icons-material/CheckCircleRounded";
import TrendingUpRoundedIcon from "@mui/icons-material/TrendingUpRounded";
import LockRoundedIcon from "@mui/icons-material/LockRounded";
// Icon for new leave requests received by HR.
import EventNoteRoundedIcon from "@mui/icons-material/EventNoteRounded";

// Icon for rejected leave requests.
import CancelRoundedIcon from "@mui/icons-material/CancelRounded";


// =========================================================
// NOTIFICATIONS PAGE
// =========================================================

export default function Notifications({
  user,
  roleKey,
  onNavigate,
}) {

  const toast = useToast();
  const [notifications, setNotifications] = useState([]);

  // Pagination: show 10 notifications per page.
  const [notificationsPage, setNotificationsPage] = useState(0);
  const NOTIFICATIONS_PER_PAGE = 10;

  useEffect(() => {
    const loadNotifications = async () => {
      try {
        const data = await apiRequest(
          "/notifications/my"
        );
        // Marks all notifications as read when the page opens.
        await apiRequest("/notifications/read-all", {
          method: "PATCH",
        });

        // Tells the sidebar and header to refresh the unread count.
        window.dispatchEvent(
          new Event("prodtrack-notifications-updated")
        );

        const formattedNotifications = (
          data.notifications || []
        ).map((notification) => {
          const type = String(
            notification.type || ""
          ).toLowerCase();

          // Identify the destination for entry submission notifications.
          let targetPage = null;

          if (type === "entry_submission_confirmation") {

            // Indexer's own daily entry.
            if (
              roleKey === "indexer" &&
              notification.link_hash === "#daily-entry"
            ) {
              targetPage = "daily-entry";
            }

            // Team Leader's personal and team entries.
            else if (roleKey === "teamLead") {

              if (
                notification.link_hash === "#my-daily-entry"
              ) {
                targetPage = "my-daily-entry";
              }

              else if (
                notification.link_hash === "#daily-entry" &&
                notification.title === "Team daily entry submitted"
              ) {
                targetPage = "daily-entry";
              }
            }
          }


          // Default notification icon and color.
          let Icon = ErrorOutlineRoundedIcon;
          let color = "#dc3545";

          // Combine notification type and title for matching.
          const notificationText = `${notification.type || ""} ${notification.title || ""}`.toLowerCase();

          // Leave approved notification.
          if (
            notificationText.includes("leave") &&
            notificationText.includes("approved")
          ) {
            Icon = CheckCircleRoundedIcon;
            color = "#15803d";

            // Leave rejected notification.
          } else if (
            notificationText.includes("leave") &&
            notificationText.includes("rejected")
          ) {
            Icon = CancelRoundedIcon;
            color = "#dc2626";

            // New leave request notification for HR.
          } else if (
            notificationText.includes("leave") &&
            (
              notificationText.includes("request") ||
              notificationText.includes("pending")
            )
          ) {
            Icon = EventNoteRoundedIcon;
            color = "#2563eb";

            // Existing guide notifications.
          } else if (type.includes("guide")) {
            Icon = MenuBookRoundedIcon;
            color = "#3478ed";

            // Existing approval and entry notifications.
          } else if (
            type.includes("approved") ||
            type.includes("entry_submission_confirmation")
          ) {
            Icon = CheckCircleRoundedIcon;
            color = "#20a36b";

            // Existing backlog notifications.
          } else if (type.includes("backlog")) {
            Icon = TrendingUpRoundedIcon;
            color = "#8060d9";

            // Existing locking notifications.
          } else if (type.includes("lock")) {
            Icon = LockRoundedIcon;
            color = "#f59e0b";
          }


          const createdDate = new Date(
            notification.created_at
          );

          const differenceMinutes = Math.max(
            0,
            Math.floor(
              (Date.now() - createdDate.getTime()) /
              60000
            )
          );

          let time = "Just now";

          if (differenceMinutes >= 1440) {
            time =
              `${Math.floor(
                differenceMinutes / 1440
              )}d ago`;
          } else if (differenceMinutes >= 60) {
            time =
              `${Math.floor(
                differenceMinutes / 60
              )}h ago`;
          } else if (differenceMinutes > 0) {
            time = `${differenceMinutes}m ago`;
          }

          return {
            id:
              notification.notification_id ||
              notification.id,
            icon: Icon,
            color,
            title: notification.title,
            message: notification.message,
            time,
            isRead: true,

            // Destination for clickable notifications.
            targetPage,
          };
        });

        setNotifications(formattedNotifications);
      } catch (error) {
        console.error(
          "Load Notifications Error:",
          error
        );
        toast.error(error.message);
      }
    };

    loadNotifications();
  }, [toast, roleKey]);

  const handleNotificationClick = async (
    notificationId,
    isRead,
    targetPage
  ) => {

    // Preserve the existing mark-as-read functionality.
    if (!isRead) {
      try {
        await apiRequest(
          `/notifications/${notificationId}/read`,
          {
            method: "PATCH",
          }
        );

        setNotifications((currentNotifications) =>
          currentNotifications.map((notification) =>
            notification.id === notificationId
              ? {
                ...notification,
                isRead: true,
              }
              : notification
          )
        );

        window.dispatchEvent(
          new Event("prodtrack-notifications-updated")
        );

      } catch (error) {
        toast.error(error.message);
        return;
      }
    }

    // Navigate even when the notification is already read.
    if (targetPage) {
      onNavigate?.(targetPage);
    }
  };

  return (
    <Box sx={{ width: "100%" }}>
      {/* BREADCRUMB */}

      <Typography
        sx={{
          color: "#6A7585",
          fontSize: 12.5,
        }}
      >
        ProdTrack · {user?.role || "User"}
      </Typography>

      {/* PAGE TITLE */}

      <Typography
        sx={{
          fontSize: 22,
          fontWeight: 800,
          mt: 0.7,
          color: "#1A2434",
        }}
      >
        Notifications
      </Typography>

      {/* DESCRIPTION */}

      <Typography
        sx={{
          color: "#6A7585",
          fontSize: 13.5,
          mt: 0.4,
          mb: 2,
        }}
      >
        Email and system alerts. Reminders for entries, corrections and guide
        updates.
      </Typography>

      {/* NOTIFICATION CARD */}

      <Paper
        elevation={0}
        sx={{
          border: "1px solid #dbe3ec",
          borderRadius: 1.5,
          overflow: "hidden",
          boxShadow: "0 2px 6px rgba(16,35,61,.08)",
        }}
      >
        {notifications
          .slice(
            notificationsPage * NOTIFICATIONS_PER_PAGE,
            (notificationsPage + 1) * NOTIFICATIONS_PER_PAGE
          )
          .map(
            (
              {
                id,
                icon: Icon,
                color,
                title,
                message,
                time,
                isRead,
                targetPage,
              },
              index
            ) => (
              <Box
                key={id}

                onClick={() =>
                  handleNotificationClick(
                    id,
                    isRead,
                    targetPage
                  )
                }

                role={targetPage ? "button" : undefined}

                tabIndex={targetPage ? 0 : undefined}

                onKeyDown={(event) => {
                  if (
                    targetPage &&
                    (
                      event.key === "Enter" ||
                      event.key === " "
                    )
                  ) {
                    event.preventDefault();

                    handleNotificationClick(
                      id,
                      isRead,
                      targetPage
                    );
                  }
                }}

                sx={{
                  cursor: targetPage ? "pointer" : "default",
                  minHeight: 68,
                  px: {
                    xs: 1.5,
                    sm: 2.2,
                  },
                  py: 1.35,
                  display: "flex",
                  alignItems: "center",
                  gap: {
                    xs: 1.2,
                    sm: 1.8,
                  },
                  borderBottom:
                    index <
                      Math.min(
                        NOTIFICATIONS_PER_PAGE,
                        notifications.length -
                        notificationsPage * NOTIFICATIONS_PER_PAGE
                      ) - 1
                      ? "1px solid #e3e8ef"
                      : "none",
                }}
              >
                {/* MUI ICON */}

                <Box
                  sx={{
                    width: 30,
                    height: 30,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color,
                    flexShrink: 0,
                  }}
                >
                  <Icon
                    sx={{
                      fontSize: 23,
                    }}
                  />
                </Box>

                {/* CONTENT */}

                <Box
                  sx={{
                    minWidth: 0,
                    flex: 1,
                  }}
                >
                  <Typography
                    sx={{
                      fontSize: 13.5,
                      fontWeight: 800,
                      color: "#1A2434",
                    }}
                  >
                    {title}
                  </Typography>

                  <Typography
                    sx={{
                      fontSize: 12.5,
                      color: "#6A7585",
                      mt: 0.35,
                    }}
                  >
                    {message}
                  </Typography>
                </Box>

                {/* TIME */}

                <Typography
                  sx={{
                    color: "#667085",
                    fontSize: 12,
                    whiteSpace: "nowrap",
                    alignSelf: "flex-start",
                    mt: 0.2,
                    flexShrink: 0,
                  }}
                >
                  {time}
                </Typography>
              </Box>
            )
          )}
      </Paper>
      {/* NOTIFICATIONS PAGINATION */}
      {notifications.length > 0 && (
        <Box
          sx={{
            display: "flex",
            justifyContent: "flex-end",
            alignItems: "center",
            gap: 1,
            px: 2,
            py: 1.5,
            mt: 0.5,
            border: "1px solid #dbe3ec",
            borderRadius: 1.5,
            bgcolor: "#fff",
          }}
        >
          <Typography
            sx={{
              fontSize: 12,
              color: "#64748b",
            }}
          >
            {notificationsPage * NOTIFICATIONS_PER_PAGE + 1}–
            {Math.min(
              (notificationsPage + 1) * NOTIFICATIONS_PER_PAGE,
              notifications.length
            )}{" "}
            of {notifications.length}
          </Typography>

          <Button
            size="small"
            disabled={notificationsPage === 0}
            onClick={() =>
              setNotificationsPage((page) => page - 1)
            }
            sx={{
              minWidth: 28,
              color: "#64748b",
            }}
          >
            ‹
          </Button>

          <Button
            size="small"
            disabled={
              (notificationsPage + 1) * NOTIFICATIONS_PER_PAGE >=
              notifications.length
            }
            onClick={() =>
              setNotificationsPage((page) => page + 1)
            }
            sx={{
              minWidth: 28,
              color: "#64748b",
            }}
          >
            ›
          </Button>
        </Box>
      )}
    </Box>
  );
}