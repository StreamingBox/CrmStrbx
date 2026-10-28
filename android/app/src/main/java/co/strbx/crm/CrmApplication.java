package co.strbx.crm;

import android.app.Application;
import android.content.Context;

import com.google.firebase.FirebaseApp;
import com.google.firebase.FirebaseOptions;

public final class CrmApplication extends Application {
    @Override
    public void onCreate() {
        super.onCreate();
        initializeFirebase(this);
    }

    static boolean initializeFirebase(Context context) {
        if (!BuildConfig.FIREBASE_CONFIGURED) return false;
        if (FirebaseApp.getApps(context).isEmpty()) {
            FirebaseApp.initializeApp(context.getApplicationContext(), new FirebaseOptions.Builder()
                    .setApiKey(BuildConfig.FIREBASE_API_KEY)
                    .setApplicationId(BuildConfig.FIREBASE_APP_ID)
                    .setProjectId(BuildConfig.FIREBASE_PROJECT_ID)
                    .setGcmSenderId(BuildConfig.FIREBASE_SENDER_ID)
                    .build());
        }
        return !FirebaseApp.getApps(context).isEmpty();
    }
}
