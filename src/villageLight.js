// Use the browser's local clock so the village follows the viewer's time zone.
export function villageLight(date = new Date()) {
  const hour = date.getHours() + date.getMinutes() / 60;
  const period = hour < 6 || hour >= 23 ? 'night' : hour < 10 ? 'morning' : hour < 18 ? 'day' : 'evening';
  const afterDark = period === 'night' || period === 'evening';
  const progress = afterDark ? ((hour + 6) % 24) / 12 : (hour - 6) / 12;
  return {
    period,
    afterDark,
    x: (afterDark ? 61 : 34) + progress * (afterDark ? 26 : 43),
    y: 17 - Math.sin(Math.PI * progress) * 11,
  };
}
import { useEffect, useState } from 'react';

export function useVillageLight() {
  const [light, setLight] = useState(villageLight);
  useEffect(() => {
    const refresh = () => setLight(villageLight());
    const timer = window.setInterval(refresh, 30000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  return light;
}
