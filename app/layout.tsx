import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://scopepay-lac.vercel.app"),
  title: "ScopePay — Projects, agreements and payments",
  description:
    "Manage project agreements, client approvals and payments for additional work in one workspace.",
  openGraph: {
    type: "website",
    url: "https://scopepay-lac.vercel.app/",
    siteName: "ScopePay",
    title: "ScopePay — Renovation changes, clearly agreed",
    description:
      "Agree on extra work, price and schedule before it starts. Explore the ScopePay hackathon prototype for small renovation firms.",
    images: [
      {
        url: "/scopepay-dashboard.jpg",
        width: 1905,
        height: 938,
        alt: "ScopePay preview workspace with simulated payment activity, project totals and approval status.",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "ScopePay — Renovation changes, clearly agreed",
    description:
      "Agree on extra work, price and schedule before it starts. A hackathon prototype for small renovation firms.",
    images: ["/scopepay-dashboard.jpg"],
  },
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
