"use client";

import { useId, useSyncExternalStore } from "react";
import type { Project } from "@/lib/scopepay-types";
import { formatMoney, paidSeries } from "@/lib/workspace-model";

const smallScreenQuery = "(max-width: 600px)";
function subscribeScreen(onChange: () => void) {
  const query = window.matchMedia(smallScreenQuery);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}
const smallScreen = () => window.matchMedia(smallScreenQuery).matches;
const serverScreen = () => false;

export function PaymentChart({ projects }: { projects: Project[] }) {
  const id = useId();
  const mobile = useSyncExternalStore(
    subscribeScreen,
    smallScreen,
    serverScreen,
  );
  const series = paidSeries(projects);
  const total = series.reduce((sum, day) => sum + day.amount, 0);
  const maximum = Math.max(100, ...series.map((day) => day.amount));
  const left = mobile ? 48 : 58;
  const right = mobile ? 344 : 682;
  const top = 16;
  const baseline = 138;
  const x = (index: number) =>
    left + (index * (right - left)) / (series.length - 1);
  const y = (amount: number) =>
    baseline - (amount / maximum) * (baseline - top);
  const points = series
    .map((day, index) => `${x(index)},${y(day.amount)}`)
    .join(" ");
  const tickLabel = (cents: number) =>
    `S$${new Intl.NumberFormat("en-SG", { notation: "compact", maximumFractionDigits: 1 }).format(cents / 100)}`;

  return (
    <figure className="sp-chart">
      <svg
        viewBox={`0 0 ${mobile ? 360 : 700} 180`}
        role="img"
        aria-labelledby={`${id}-title ${id}-description`}
      >
        <title id={`${id}-title`}>
          Daily payments over the last seven days
        </title>
        <desc id={`${id}-description`}>
          Recorded payment totals in Singapore dollars, grouped by Singapore
          calendar date. Total: {formatMoney(total)}.
        </desc>
        <g aria-hidden="true">
          {[maximum, maximum / 2, 0].map((amount, index) => (
            <g key={index}>
              <line
                className="sp-chart-grid"
                x1={left}
                y1={y(amount)}
                x2={right}
                y2={y(amount)}
                stroke="#e8ebef"
                strokeWidth="1"
              />
              <text
                className="sp-chart-axis"
                x={left - 10}
                y={y(amount) + 4}
                textAnchor="end"
                fill="#687385"
                fontSize="11"
              >
                {tickLabel(amount)}
              </text>
            </g>
          ))}
          {total > 0 ? (
            <>
              <polygon
                className="sp-chart-area"
                points={`${left},${baseline} ${points} ${right},${baseline}`}
                fill="#635bff"
                fillOpacity="0.06"
              />
              <polyline
                className="sp-chart-line"
                points={points}
                fill="none"
                stroke="#635bff"
                strokeWidth="2.25"
                strokeLinejoin="round"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
              {series.map((day, index) => (
                <circle
                  className="sp-chart-point"
                  key={day.key}
                  cx={x(index)}
                  cy={y(day.amount)}
                  r="3"
                  fill="#635bff"
                  stroke="white"
                  strokeWidth="1.5"
                >
                  <title>
                    {day.label}: {formatMoney(day.amount)}
                  </title>
                </circle>
              ))}
            </>
          ) : (
            <line
              className="sp-chart-line"
              x1={left}
              y1={baseline}
              x2={right}
              y2={baseline}
              stroke="#aab2c0"
              strokeWidth="1.5"
            />
          )}
          {series.map(
            (day, index) =>
              (!mobile || index === 0 || index === 3 || index === 6) && (
                <text
                  className="sp-chart-axis"
                  key={day.key}
                  x={x(index)}
                  y="164"
                  textAnchor={
                    index === 0
                      ? "start"
                      : index === series.length - 1
                        ? "end"
                        : "middle"
                  }
                  fill="#687385"
                  fontSize="11"
                >
                  {day.label}
                </text>
              ),
          )}
        </g>
      </svg>
      {total === 0 && (
        <p className="sp-chart-empty">
          No payments recorded in the last 7 days.
        </p>
      )}
      <figcaption className="sp-chart-legend">
        <span>Daily payment volume</span>
        <span>{formatMoney(total)} over 7 days · Singapore time</span>
      </figcaption>
      <ul className="sr-only" aria-label="Daily recorded payment totals">
        {series.map((day) => (
          <li key={day.key}>
            <time dateTime={day.key}>{day.label}</time>:{" "}
            {formatMoney(day.amount)}
          </li>
        ))}
      </ul>
    </figure>
  );
}

export default PaymentChart;
