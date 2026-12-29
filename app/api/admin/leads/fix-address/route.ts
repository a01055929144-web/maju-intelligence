import { getAdminSession } from "@/lib/auth";
import { handleLeadAddressFix } from "@/lib/lead-address-fix";

export const dynamic = "force-dynamic";

async function handle(request: Request) {
  try {
    if (!(await getAdminSession())) return Response.json({}, {status:401});
    return await handleLeadAddressFix(request);
  } catch {
    return Response.json({message:"위치 정보를 처리하지 못했습니다."}, {status:500});
  }
}

export { handle as GET, handle as PATCH, handle as POST };
