import { redirect } from "next/navigation";
import { createArtist } from "@/app/actions";
import { IDENTITY_PLATFORMS } from "@/lib/options";

export default function NewArtistPage() {
  async function action(formData: FormData) {
    "use server";
    const id = await createArtist(formData);
    redirect(`/artists/${id}`);
  }

  return (
    <div className="max-w-3xl">
      <h1 className="text-2xl font-semibold mb-1">Add Artist</h1>
      <p className="text-sm text-zinc-400 mb-6">Create a persistent artist record and optionally attach one exact platform identity.</p>
      <form action={action} className="card p-6 space-y-5">
        <div>
          <label className="label">Artist name *</label>
          <input name="displayName" required className="input" placeholder="e.g. Jane Doe" />
        </div>
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="label">Country code</label>
            <input name="countryCode" maxLength={2} className="input" placeholder="GB" />
          </div>
          <div>
            <label className="label">Primary genre</label>
            <input name="primaryGenre" className="input" placeholder="Indie pop" />
          </div>
        </div>
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="label">Identity platform</label>
            <select name="identityPlatform" className="input" defaultValue="">
              <option value="">Add later</option>
              {IDENTITY_PLATFORMS.map((platform) => <option key={platform} value={platform}>{platform}</option>)}
            </select>
          </div>
          <div>
            <label className="label">External ID</label>
            <input name="externalId" className="input" placeholder="Platform-specific ID" />
          </div>
        </div>
        <button className="btn-primary">Create artist</button>
      </form>
    </div>
  );
}
