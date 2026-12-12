import { useMemo, useState } from 'react';
import {
  Cloud,
  CloudDrizzle,
  CloudRain,
  Droplets,
  Eye,
  MapPin,
  MoonStar,
  Sun,
  Wind,
} from 'lucide-react';

interface WeatherAppProps {
  virtualNow: Date;
}

interface CityProfile {
  name: string;
  baseTemp: number;
  condition: 'Klar' | 'Heiter' | 'Bewölkt' | 'Leichter Regen';
  windKmh: number;
  humidity: number;
  uv: number;
}

const CITIES: CityProfile[] = [
  { name: 'Berlin', baseTemp: 17, condition: 'Heiter', windKmh: 14, humidity: 58, uv: 4 },
  { name: 'München', baseTemp: 19, condition: 'Klar', windKmh: 9, humidity: 51, uv: 5 },
  { name: 'Hamburg', baseTemp: 14, condition: 'Leichter Regen', windKmh: 24, humidity: 79, uv: 2 },
  { name: 'Köln', baseTemp: 18, condition: 'Bewölkt', windKmh: 16, humidity: 64, uv: 3 },
  { name: 'Zürich', baseTemp: 16, condition: 'Klar', windKmh: 11, humidity: 55, uv: 5 },
  { name: 'Wien', baseTemp: 20, condition: 'Heiter', windKmh: 13, humidity: 49, uv: 5 },
];

export function WeatherApp({ virtualNow }: WeatherAppProps) {
  const [selectedCity, setSelectedCity] = useState(CITIES[0].name);
  const city = CITIES.find((c) => c.name === selectedCity) || CITIES[0];

  const hour = virtualNow.getHours();
  const isNight = hour < 6 || hour >= 20;
  const isDusk = hour >= 17 && hour < 20;

  // Temperature smoothly varies with the global Admin time of day
  const diurnalOffset = Math.round(Math.sin(((hour - 9) / 24) * Math.PI * 2) * 4);
  const currentTemp = city.baseTemp + diurnalOffset;

  const skyGradient = isNight
    ? 'from-slate-950 via-indigo-950 to-slate-900'
    : isDusk
    ? 'from-indigo-900 via-rose-800 to-amber-700'
    : city.condition === 'Leichter Regen'
    ? 'from-slate-700 via-slate-800 to-slate-900'
    : 'from-sky-500 via-blue-600 to-indigo-800';

  const hourly = useMemo(() => {
    return Array.from({ length: 8 }, (_, idx) => {
      const h = (hour + idx) % 24;
      const offset = Math.round(Math.sin(((h - 9) / 24) * Math.PI * 2) * 4);
      return {
        label: idx === 0 ? 'Jetzt' : `${String(h).padStart(2, '0')}:00`,
        temp: city.baseTemp + offset,
        night: h < 6 || h >= 20,
      };
    });
  }, [hour, city.baseTemp]);

  const weekly = useMemo(() => {
    const days = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
    const baseDay = virtualNow.getDay();
    return Array.from({ length: 7 }, (_, i) => {
      const dayName = i === 0 ? 'Heute' : days[(baseDay + i) % 7];
      const delta = ((i * 3 + city.baseTemp) % 5) - 2;
      return {
        day: dayName,
        min: city.baseTemp - 5 + delta,
        max: city.baseTemp + 3 + delta,
      };
    });
  }, [virtualNow, city.baseTemp]);

  function renderConditionIcon(night: boolean, cond: CityProfile['condition'], size = 'w-6 h-6') {
    if (cond === 'Leichter Regen') return <CloudRain className={`${size} text-sky-200`} />;
    if (cond === 'Bewölkt') return <Cloud className={`${size} text-slate-200`} />;
    if (night) return <MoonStar className={`${size} text-amber-200`} />;
    if (cond === 'Heiter') return <CloudDrizzle className={`${size} text-amber-200`} />;
    return <Sun className={`${size} text-amber-300`} />;
  }

  return (
    <div
      className={`h-full w-full overflow-y-auto bg-gradient-to-b ${skyGradient} text-white pb-20 transition-colors duration-700`}
    >
      <div className="max-w-4xl mx-auto p-4 sm:p-8 space-y-6">
        {/* City Selector */}
        <div className="flex flex-wrap items-center gap-2">
          {CITIES.map((c) => (
            <button
              key={c.name}
              type="button"
              onClick={() => setSelectedCity(c.name)}
              className={`h-9 px-3.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                c.name === city.name
                  ? 'bg-white text-slate-950 shadow-sm'
                  : 'bg-white/15 hover:bg-white/25 text-white'
              }`}
            >
              <MapPin className="w-3.5 h-3.5" />
              <span>{c.name}</span>
            </button>
          ))}
        </div>

        {/* Hero Weather Summary */}
        <div className="text-center py-4 space-y-1">
          <div className="text-sm font-medium text-white/80">
            {virtualNow.toLocaleDateString('de-DE', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
            })}
          </div>
          <h1 className="text-3xl sm:text-4xl font-display font-bold tracking-tight">{city.name}</h1>
          <div className="text-7xl sm:text-8xl font-display font-light tracking-tighter font-mono-num">
            {currentTemp}°
          </div>
          <div className="flex items-center justify-center gap-2 text-base font-medium text-white/90">
            {renderConditionIcon(isNight, city.condition, 'w-5 h-5')}
            <span>{isNight && city.condition === 'Klar' ? 'Klare Nacht' : city.condition}</span>
          </div>
          <div className="text-xs text-white/75 font-mono-num">
            H:{city.baseTemp + 4}° · T:{city.baseTemp - 5}°
          </div>
        </div>

        {/* Hourly Forecast */}
        <div className="rounded-3xl bg-white/12 backdrop-blur-xl border border-white/15 p-4 sm:p-5 space-y-3">
          <div className="text-xs font-semibold text-white/75">Stündliche Vorhersage</div>
          <div className="grid grid-cols-4 sm:grid-cols-8 gap-2 text-center">
            {hourly.map((item) => (
              <div
                key={item.label}
                className="rounded-2xl bg-black/15 py-3 px-2 flex flex-col items-center gap-2"
              >
                <span className="text-[11px] font-medium text-white/80">{item.label}</span>
                {renderConditionIcon(item.night, city.condition, 'w-5 h-5')}
                <span className="text-sm font-bold font-mono-num">{item.temp}°</span>
              </div>
            ))}
          </div>
        </div>

        {/* Weekly + Metrics Split */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-3xl bg-white/12 backdrop-blur-xl border border-white/15 p-5 space-y-3">
            <div className="text-xs font-semibold text-white/75">7-Tage-Trend</div>
            <div className="divide-y divide-white/10">
              {weekly.map((d) => (
                <div key={d.day} className="py-2.5 flex items-center justify-between text-sm">
                  <span className="w-16 font-medium">{d.day}</span>
                  {renderConditionIcon(false, city.condition, 'w-4 h-4')}
                  <div className="flex items-center gap-3 font-mono-num text-xs">
                    <span className="text-white/65">{d.min}°</span>
                    <div className="w-20 h-1.5 rounded-full bg-white/20 overflow-hidden">
                      <div className="h-full bg-gradient-to-r from-sky-300 to-amber-300 rounded-full w-3/4" />
                    </div>
                    <span className="font-semibold">{d.max}°</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-3xl bg-white/12 backdrop-blur-xl border border-white/15 p-4 flex flex-col justify-between">
              <div className="text-xs text-white/75 flex items-center gap-1.5">
                <Wind className="w-3.5 h-3.5" />
                <span>Wind</span>
              </div>
              <div className="text-2xl font-display font-bold font-mono-num">
                {city.windKmh} <span className="text-sm font-normal">km/h</span>
              </div>
              <div className="text-[11px] text-white/70">Böen leicht aus West</div>
            </div>

            <div className="rounded-3xl bg-white/12 backdrop-blur-xl border border-white/15 p-4 flex flex-col justify-between">
              <div className="text-xs text-white/75 flex items-center gap-1.5">
                <Droplets className="w-3.5 h-3.5" />
                <span>Feuchtigkeit</span>
              </div>
              <div className="text-2xl font-display font-bold font-mono-num">{city.humidity}%</div>
              <div className="text-[11px] text-white/70">Taupunkt bei {currentTemp - 6}°</div>
            </div>

            <div className="rounded-3xl bg-white/12 backdrop-blur-xl border border-white/15 p-4 flex flex-col justify-between">
              <div className="text-xs text-white/75 flex items-center gap-1.5">
                <Sun className="w-3.5 h-3.5" />
                <span>UV-Index</span>
              </div>
              <div className="text-2xl font-display font-bold font-mono-num">
                {isNight ? 0 : city.uv}
              </div>
              <div className="text-[11px] text-white/70">{isNight ? 'Niedrig' : 'Mäßig'}</div>
            </div>

            <div className="rounded-3xl bg-white/12 backdrop-blur-xl border border-white/15 p-4 flex flex-col justify-between">
              <div className="text-xs text-white/75 flex items-center gap-1.5">
                <Eye className="w-3.5 h-3.5" />
                <span>Sichtweite</span>
              </div>
              <div className="text-2xl font-display font-bold font-mono-num">18 km</div>
              <div className="text-[11px] text-white/70">Klare Sicht</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
