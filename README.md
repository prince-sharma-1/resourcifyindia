# Resourcify India

The Staff CRM uses Google sign-in and Cloud Firestore for shared employee, firm, opening and enquiry records. Firestore rules restrict staff access and job publishing to the existing owner's verified Google account.

In **Staff CRM → Openings**, add a job and choose **Draft**, **Published**, or **Closed**. Add the employer in **Firms** first if needed. Only published openings appear publicly. Existing shared openings marked Open appear as drafts until a staff member publishes them. Browser-local demo data is never imported. Netlify handles the public staffing enquiry form.

Deploy `firestore.rules` to the configured Firebase project before publishing the updated site to Netlify. Verify that a signed-out visitor can read published jobs and that an unapproved Google account cannot access the staff workspace or publish jobs.

Serve `dist` with a static HTTP server to preview the public site. For staff sign-in, use the authorized production domain. The Firestore workspace currently stores its records in one versioned document, which is subject to Firestore's 1 MiB document limit.

Browser push runs in a Netlify function. Résumé applications still go to Firestore under its existing rules. After Firestore accepts the application and PDF, Netlify sends a notification using browser subscriptions kept in private Netlify Blobs. In Staff CRM, select **Enable browser push** on each device that should receive alerts. The alert contains no applicant details.
