import type { Stream } from "../types";
export async function getStream({link}:{link:string;type:string;providerContext:any}):Promise<Stream[]>{const id=Number(String(link).replace(/^anilist:/,""));return Number.isFinite(id)&&id>0?[{server:"AniList",link:`https://anilist.co/anime/${id}`,type:"webview",tag:"Metadata and official watch links; no video hosted by AniList"}]:[];}
