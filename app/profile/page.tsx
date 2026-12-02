import Link from "next/link";
import { removePhoto, savePhoto, saveProfile } from "@/app/actions";
import { ProfileForm } from "@/components/account-forms";
import { PhotoPicker } from "@/components/photo-picker";
import { Card, ChevronIcon, PageHeader, titleClass } from "@/components/ui";
import { requireMember } from "@/lib/auth";
import { getPerson } from "@/lib/people";

// Your profile: photo, name, a short bio, three easy prompts, and (optionally) your birthday.
// The family sees all of it at the top of your page. Opened from "Edit profile" on your page.
export default async function ProfilePage() {
  const me = await requireMember();
  const p = (await getPerson(me.family_id, me.id))!;
  return (
    <div className="mx-auto flex max-w-xl flex-col gap-6">
      <div>
        <Link href={`/people/${me.id}`} className="-ml-1 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-accent-700 hover:text-accent-900">
          <ChevronIcon className="h-4 w-4 rotate-180" />
          Your page
        </Link>
        <PageHeader title="Your profile">What your family sees about you.</PageHeader>
      </div>
      <Card className="rise">
        <h2 className={`${titleClass} mb-4`}>Photo</h2>
        <PhotoPicker id={me.id} name={p.full_name} photo={p.avatar_url} save={savePhoto} remove={removePhoto} />
      </Card>
      <Card className="rise [animation-delay:80ms]">
        <h2 className={`${titleClass} mb-4`}>About you</h2>
        <ProfileForm
          action={saveProfile}
          values={{
            full_name: p.full_name,
            bio: p.bio ?? "",
            training_for: p.training_for ?? "",
            favorite_workout: p.favorite_workout ?? "",
            fun_fact: p.fun_fact ?? "",
            birthday_md: p.birthday_md ?? "",
          }}
        />
      </Card>
    </div>
  );
}
