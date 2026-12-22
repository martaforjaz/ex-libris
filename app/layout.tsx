import type { Metadata } from "next";
export const metadata: Metadata = {
 title: "Ex Libris",
 description: "Explore a personal collection of books and track your reading.",
 robots:{index:false,follow:false}
}
export default function RootLayout({children}:{children:React.ReactNode}){
 return <html lang="en"><body>{children}</body></html>
}
