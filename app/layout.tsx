import type {Metadata,Viewport} from 'next';
import '@fontsource/inter/400.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource/noto-sans-devanagari/400.css';
import '@fontsource/noto-sans-devanagari/600.css';
import '@fontsource/playfair-display/latin-600.css';
import './styles.css';
export const metadata:Metadata={title:'QueueLess',description:'Live salon queue',manifest:'/manifest.webmanifest',referrer:'no-referrer'};
export const viewport:Viewport={themeColor:'#a34530'};
export default function Layout({children}:{children:React.ReactNode}) {
 return <html lang="en" suppressHydrationWarning><body>{children}</body></html>;
}
