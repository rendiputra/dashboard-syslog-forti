import { useQueryClient } from "@tanstack/react-query";

export function validateSiteInput(v: { code: string; name: string; timezone: string }): string | null {
  if (!v.code.trim()) return "Site code is required.";
  if (!v.name.trim()) return "Site name is required.";
  if (!v.timezone.trim()) return "Timezone is required.";
  return null;
}

export function validateInterfaceInput(v: {
  devid: string;
  vd: string;
  interface_name: string;
  capacity_mbps: number;
}): string | null {
  if (!v.devid.trim()) return "DevID is required.";
  if (!v.vd.trim()) return "VDOM is required.";
  if (!v.interface_name.trim()) return "Interface name is required.";
  if (!Number.isFinite(v.capacity_mbps) || v.capacity_mbps <= 0) {
    return "Capacity must be greater than 0.";
  }
  return null;
}

export function useInvalidateMetadata(keys: string[][]) {
  const queryClient = useQueryClient();
  return () => {
    for (const key of keys) {
      void queryClient.invalidateQueries({ queryKey: key });
    }
  };
}
