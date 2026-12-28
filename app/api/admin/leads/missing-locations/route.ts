import { getAdminSession } from "@/lib/auth";
import { missingLocations } from "@/lib/admin-missing-locations";

export const dynamic = "force-dynamic";

async function handle(request: Request) {
  try {
    if (!(await getAdminSession())) return Response.json({}, {status:401});
    return await missingLocations(request);
  } catch {
    return Response.json({message:"위치 정보를 처리하지 못했습니다."}, {status:500});
  }
}

export { handle as GET, handle as PATCH, handle as POST };
