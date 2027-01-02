import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
    title: "AutoApply",
    description: "Find internships and new-grad jobs, with each application filled in for you to check and submit.",
};

export default function RootLayout({
    children,
}: Readonly<{
    children: React.ReactNode;
}>) {
    return (
        <html lang="en" className="dark">
            <body className="antialiased">
                {children}
            </body>
        </html>
    );
}
