export type ProjectStatus = "queued" | "processing" | "ready" | "failed";

export interface User {
  id: string;
  email: string;
  name: string;
}

export interface RoomStat {
  /** missing on models generated before room design existed */
  index: number;
  x: number;
  z: number;
  area_m2: number;
  polygon?: number[][];
}

export interface DoorStat {
  x: number;
  z: number;
  nx: number;
  nz: number;
  exterior: boolean;
}

export interface RoofPlan {
  recommended: "hip" | "gable" | "flat" | "hidden";
  /** rectangles inside the building that together cover it: [min_x, min_z, max_x, max_z, then the eave
   *  overhang on each of those four sides] (older models give only the first four) */
  parts: number[][];
  /** outlines of any corners the rectangles miss, roofed flat */
  fill?: number[][][];
  outline: number[][];
  inner: number[][] | null;
}

export interface ProjectStats {
  width_m: number;
  depth_m: number;
  wall_height_m: number;
  floor_area_m2: number;
  room_count: number;
  opening_count: number;
  rooms: RoomStat[];
  doors?: DoorStat[];
  spawn: { x: number; z: number; look_x?: number; look_z?: number };
  bounds: { min_x: number; max_x: number; min_z: number; max_z: number };
  /** Detected roof type and the shapes to build it from (models built before roofs existed lack it). */
  roof?: RoofPlan | null;
  scale_method: string;
  detection?: string;
  door_count?: number;
  window_count?: number;
  warnings: string[];
  triangles: number;
  model_bytes?: number;
}

export interface Project {
  id: string;
  name: string;
  original_filename: string;
  status: ProjectStatus;
  progress: number;
  stage: string;
  error: string | null;
  wall_height_m: number;
  reference_width_m: number | null;
  stats: ProjectStats | null;
  model_url: string | null;
  preview_url: string | null;
  share_token: string | null;
  source_url: string | null;
  has_plan: boolean;
  created_at: string;
  updated_at: string;
}

export interface SharedProject {
  name: string;
  stats: ProjectStats | null;
  model_url: string;
  design: import("@/lib/design").Design | null;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

async function toError(res: Response): Promise<ApiError> {
  try {
    const body = await res.json();
    if (body?.error?.message) return new ApiError(res.status, body.error.code ?? "error", body.error.message);
  } catch {
    /* not JSON */
  }
  if (res.status >= 500) return new ApiError(res.status, "server_error", "The server is unavailable. Is the backend running?");
  return new ApiError(res.status, "error", `Request failed (${res.status})`);
}

export async function api<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, headers, ...rest } = init;
  let res: Response;
  try {
    res = await fetch(path, {
      credentials: "same-origin",
      ...rest,
      headers: json !== undefined ? { "Content-Type": "application/json", ...headers } : headers,
      body: json !== undefined ? JSON.stringify(json) : rest.body,
    });
  } catch {
    throw new ApiError(0, "network_error", "Can't reach the server. Check your connection.");
  }
  if (!res.ok) throw await toError(res);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/** Multipart upload with progress (fetch can't report upload progress). */
export function uploadPlan(form: FormData, onProgress: (pct: number) => void): Promise<Project> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/projects");
    xhr.withCredentials = true;
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onerror = () => reject(new ApiError(0, "network_error", "Upload failed. Check your connection."));
    xhr.onload = async () => {
      const res = new Response(xhr.responseText, { status: xhr.status });
      if (xhr.status >= 200 && xhr.status < 300) resolve(JSON.parse(xhr.responseText));
      else reject(await toError(res));
    };
    xhr.send(form);
  });
}

export const errorMessage = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");

export interface PublicConfig {
  ai_available: boolean;
  max_upload_mb: number;
  google_client_id: string | null;
}
