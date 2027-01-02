import type {MetadataRoute} from "next";
export const dynamic="force-static";
export default function robots():MetadataRoute.Robots {
 // Allow crawlers to observe noindex/canonical on the preserved compatibility routes.
 return {rules:{userAgent:"*",allow:"/"},sitemap:"https://projectnyra.com/sitemap.xml"};
}
