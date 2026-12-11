import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ViralLens — Chat with your documents",
  description: "Upload your documents and get grounded answers with citations.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
