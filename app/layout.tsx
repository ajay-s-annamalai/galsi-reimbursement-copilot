import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "GALSI Reimbursement & Market Access Copilot",
  description: "Turn a 510(k) summary into a sourced draft reimbursement plan.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
