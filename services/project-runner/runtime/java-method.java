// Compiled into the trusted Java runtime image. The JSON library is pinned in that image.
package runner;
import java.io.*;
import java.lang.reflect.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;
import javax.tools.*;
import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.type.TypeFactory;
public final class Main {
  public static void main(String[] args) {
    try {
      ObjectMapper json = new ObjectMapper();
      JsonNode input = json.readTree(System.in);
      if (!"java-method".equals(input.path("adapter").asText())) System.exit(20);
      String name = input.path("className").asText();
      if (!name.matches("[A-Za-z_$][A-Za-z0-9_$.]*")) System.exit(21);
      Path output = Path.of("/tmp/classes"); Files.createDirectories(output);
      JavaCompiler compiler = ToolProvider.getSystemJavaCompiler();
      List<String> sources;
      try (var paths = Files.walk(Path.of("/workspace"))) { sources = paths.filter(p -> p.toString().endsWith(".java")).map(Path::toString).toList(); }
      if (sources.isEmpty() || compiler.run(null, null, null, "-proc:none", "-d", output.toString(), sources.toArray(String[]::new)) != 0) System.exit(22);
      URLClassLoader loader = new URLClassLoader(new URL[]{output.toUri().toURL()}, Main.class.getClassLoader());
      Class<?> type = Class.forName(name, true, loader);
      Method method = Arrays.stream(type.getDeclaredMethods()).filter(m -> m.getName().equals(input.path("method").asText()) && m.getParameterCount() == input.path("args").size()).findFirst().orElseThrow();
      method.setAccessible(true);
      Object target = Modifier.isStatic(method.getModifiers()) ? null : type.getDeclaredConstructor().newInstance();
      Object[] values = new Object[method.getParameterCount()];
      for (int i=0; i<values.length; i++) values[i] = json.convertValue(input.path("args").get(i), TypeFactory.defaultInstance().constructType(method.getGenericParameterTypes()[i]));
      PrintStream resultStream = System.out; ByteArrayOutputStream ignored = new ByteArrayOutputStream();
      Object result; try { System.setOut(new PrintStream(ignored, true, StandardCharsets.UTF_8)); result = method.invoke(target, values); } finally { System.setOut(resultStream); }
      System.out.print(json.writeValueAsString(result));
    } catch (Throwable error) { System.exit(23); }
  }
}
