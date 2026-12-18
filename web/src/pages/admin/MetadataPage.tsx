import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader } from "@/components/primitives/PageHeader";
import { MetadataSitesTab } from "./components/MetadataSitesTab";
import { MetadataHaGroupsTab } from "./components/MetadataHaGroupsTab";
import { MetadataDevicesTab } from "./components/MetadataDevicesTab";
import { MetadataInterfacesTab } from "./components/MetadataInterfacesTab";

export { validateInterfaceInput, validateSiteInput } from "./components/metadata-utils";

export function MetadataPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Network metadata"
        subtitle="Manage sites, HA groups, device mappings, and interface capacities. Changes immediately affect executive site labels and WAN utilization."
      />

      <Tabs defaultValue="sites" className="space-y-4">
        <TabsList
          aria-label="Metadata categories"
          className="h-auto w-full flex-wrap justify-start sm:w-auto sm:flex-nowrap"
        >
          <TabsTrigger value="sites">Sites</TabsTrigger>
          <TabsTrigger value="ha">HA groups</TabsTrigger>
          <TabsTrigger value="devices">Devices</TabsTrigger>
          <TabsTrigger value="interfaces">Interfaces / WAN</TabsTrigger>
        </TabsList>
        <TabsContent value="sites" className="mt-4">
          <MetadataSitesTab />
        </TabsContent>
        <TabsContent value="ha" className="mt-4">
          <MetadataHaGroupsTab />
        </TabsContent>
        <TabsContent value="devices" className="mt-4">
          <MetadataDevicesTab />
        </TabsContent>
        <TabsContent value="interfaces" className="mt-4">
          <MetadataInterfacesTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
