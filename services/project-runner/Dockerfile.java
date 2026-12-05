FROM maven:3.9.9-eclipse-temurin-21 AS build
WORKDIR /build
COPY runtime/java-runner-pom.xml pom.xml
COPY runtime/java-method.java src/main/java/runner/Main.java
RUN mvn -q -DskipTests package
FROM maven:3.9.9-eclipse-temurin-21
RUN apt-get update && apt-get install -y --no-install-recommends util-linux && rm -rf /var/lib/apt/lists/*
COPY --from=build /build/target/project-runner-harness-1.0.0.jar /opt/codebench-runner/java-method.jar
COPY --from=build /root/.m2/repository /opt/codebench-m2
RUN chmod 0444 /opt/codebench-runner/java-method.jar && chmod -R a=rX /opt/codebench-m2 && chmod 0555 /opt/codebench-runner
USER 65532:65532
