import type {MetadataRoute} from "next";
export const dynamic="force-static";
export default function sitemap():MetadataRoute.Sitemap {
 return [{url:"https://projectnyra.com/"},{url:"https://projectnyra.com/3d/"}];
}
