/* ---------------------------------------------------------------------------
   Timecard build config.

   Fill these in to ship EmailJS with the site, so verification emails work for
   every visitor on every device. Values saved in Settings → Integrations take
   priority over this file, which is handy for one admin's browser.

   EmailJS dashboard → Email Services: copy the Service ID.
   EmailJS dashboard → Email Templates: copy the Template ID.
   EmailJS dashboard → Account → General: copy the Public Key.

   Your template must use these variables somewhere (subject and body):
     {{to_email}}  {{passcode}}  {{verification_code}}  {{message}}
     {{purpose}}   {{app_name}}  {{expires_in}}
   --------------------------------------------------------------------------- */

export const EMAILJS = {
  serviceId: '',
  templateId: '',
  publicKey: '',
};

/* ---------------------------------------------------------------------------
   Cloud database (Convex) baked into the build.

   Leave this empty to keep every install on its own local database. Set it to
   your deployment URL (https://your-project.convex.cloud) to ship an APK or a
   website that is already connected: the same workspace is then shared by the
   web app, the desktop app and the phone.

   Priority at runtime: window.__CONVEX_URL__ → Settings → Data & storage →
   this value. A device that set its own URL in Settings keeps using it.

   Never put a Convex deploy key or any other secret here — this file ships
   inside the app and anyone can read it.
   --------------------------------------------------------------------------- */
export const CONVEX_URL = '';
