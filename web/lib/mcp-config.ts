/** Public MCP endpoint agents connect to; override per environment with NEXT_PUBLIC_MCP_URL. */
import { API_URL } from "@/lib/seo";

export const MCP_SERVER_URL = process.env.NEXT_PUBLIC_MCP_URL ?? `${API_URL}/mcp`;
