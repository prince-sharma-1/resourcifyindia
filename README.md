# Resourcify India client demo

The Staff CRM uses Google sign-in and Cloud Firestore for shared employee, firm, opening and enquiry records. The rules in `firestore.rules` restrict access to the approved Google account. The shared workspace starts empty. Existing browser-local demo records are not imported. Public sample openings and applications are separate from the staff workspace. The public staffing enquiry form is handled by Netlify.

Serve `dist` with a static HTTP server to preview the public site. For staff sign-in, use the authorized production domain. The Firestore workspace currently stores its records in one versioned document, which is subject to Firestore's 1 MiB document limit.
