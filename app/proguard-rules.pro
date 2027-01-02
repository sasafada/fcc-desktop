# Embaralha os nomes do código do app. Sem otimização, para não mudar comportamento.
-dontoptimize
-repackageclasses 'a'
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod

# pontos chamados por nome: JavaScript, Linux embutido e Android
-keepclassmembers class * { @android.webkit.JavascriptInterface <methods>; }

# bibliotecas ficam como vieram (apksig lê as próprias anotações; o terminal usa código nativo)
-keep class com.android.apksig.** { *; }
-keep class com.termux.** { *; }
-keep class org.apache.commons.compress.** { *; }
-keep class androidx.webkit.** { *; }

# formatos opcionais do commons-compress que o app não usa
-dontwarn org.tukaani.xz.**
-dontwarn com.github.luben.zstd.**
-dontwarn org.brotli.dec.**
-dontwarn org.objectweb.asm.**
-dontwarn javax.annotation.**
-dontwarn org.chromium.support_lib_boundary.**
