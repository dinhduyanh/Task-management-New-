import { dateLocale, tr } from '../i18n';

/** "Just now", "2 minutes ago", "1 hour ago", "Yesterday", "3 days ago", then the date, in the current language. */
export function relativeTime(value, now = Date.now()) {
  const time = new Date(value).getTime();
  if (!Number.isFinite(time)) return '';
  const seconds = Math.max(0, Math.round((now - time) / 1000));
  if (seconds < 60) return tr('Just now');
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return minutes === 1 ? tr('1 minute ago') : tr('$0 minutes ago', minutes);
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours === 1 ? tr('1 hour ago') : tr('$0 hours ago', hours);
  const days = Math.floor(hours / 24);
  if (days === 1) return tr('Yesterday');
  if (days < 7) return tr('$0 days ago', days);
  if (days < 30) return Math.floor(days / 7) === 1 ? tr('1 week ago') : tr('$0 weeks ago', Math.floor(days / 7));
  return new Date(time).toLocaleDateString(dateLocale(), { day: '2-digit', month: '2-digit', year: 'numeric' });
}
