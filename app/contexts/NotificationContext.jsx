'use client';

import { createContext, useContext, useState, useEffect, useCallback } from 'react';

const NotificationContext = createContext();

export function NotificationProvider({ children }) {
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [lastSeenTimestamp, setLastSeenTimestamp] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  // Load last seen timestamp from localStorage on mount
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const stored = localStorage.getItem('lastSeenArticleTimestamp');
    if (stored) {
      setLastSeenTimestamp(new Date(stored));
    } else {
      const now = new Date();
      setLastSeenTimestamp(now);
      localStorage.setItem('lastSeenArticleTimestamp', now.toISOString());
    }
    setIsLoading(false);
  }, []);

  const fetchRecentNotifications = useCallback(async (lastSeen) => {
    try {
      const res = await fetch('/api/notifications/recent');
      if (!res.ok) return;
      const data = await res.json();
      const unread = [];

      (data.articles || []).forEach((item) => {
        const articleDate = item.createdAt ? new Date(item.createdAt) : null;
        if (articleDate && !Number.isNaN(articleDate.getTime()) && articleDate > lastSeen) {
          unread.push({
            ...item,
            createdAt: articleDate,
            isUnread: true,
          });
        }
      });

      setNotifications(unread);
      setUnreadCount(unread.length);
    } catch (error) {
      console.error('Notification fetch error:', error);
    }
  }, []);

  // Poll server-cached endpoint instead of opening a live Firestore onSnapshot per visitor
  useEffect(() => {
    if (!lastSeenTimestamp || isLoading) return;

    fetchRecentNotifications(lastSeenTimestamp);

    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        fetchRecentNotifications(lastSeenTimestamp);
      }
    }, 300000);

    return () => clearInterval(interval);
  }, [lastSeenTimestamp, isLoading, fetchRecentNotifications]);

  const markAllAsRead = () => {
    if (typeof window === 'undefined') return;
    const now = new Date();
    setLastSeenTimestamp(now);
    localStorage.setItem('lastSeenArticleTimestamp', now.toISOString());
    setUnreadCount(0);
    setNotifications([]);
  };

  const markAsRead = (articleId) => {
    setNotifications((prev) => prev.filter((n) => n.id !== articleId));
    setUnreadCount((prev) => Math.max(0, prev - 1));
  };

  return (
    <NotificationContext.Provider
      value={{
        notifications,
        unreadCount,
        markAllAsRead,
        markAsRead,
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error('useNotifications must be used within NotificationProvider');
  }
  return context;
}
