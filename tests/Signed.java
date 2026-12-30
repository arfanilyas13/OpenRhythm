import java.util.jar.*;
import java.io.*;
public class Signed {
    public static void main(String[] args)throws Exception{
        try(JarFile jar=new JarFile(args[0],true)){
            int entries=0;
            var els=jar.entries();
            while(els.hasMoreElements()){
                var e=els.nextElement();
                try(var s=jar.getInputStream(e)){s.transferTo(OutputStream.nullOutputStream());}
                if(e.getName().startsWith("META-INF/"))continue;
                if(e.getCodeSigners()==null || e.getCodeSigners().length!=1)throw new AssertionError(e);
                entries++;
            }
            System.out.println(entries+" JAR entries signed and verified");
        }
    }
}
