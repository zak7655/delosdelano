FROM maven:3.9.9-eclipse-temurin-21-alpine AS build
WORKDIR /workspace

COPY pom.xml ./
COPY src ./src
RUN mvn -B -ntp -DskipTests package

FROM eclipse-temurin:21-jre-alpine
WORKDIR /app

COPY --from=build /workspace/target/api-0.0.1-SNAPSHOT.jar /app/application.jar

ENV SERVER_ADDRESS=0.0.0.0 \
    PORT=8081
EXPOSE 8081

USER 10001
ENTRYPOINT ["java", "-jar", "/app/application.jar"]
